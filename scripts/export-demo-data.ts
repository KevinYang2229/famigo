/**
 * 從已錄製的 Claude Haiku 5.5（extract-v3）輸出匯出 Web demo 資料。
 * 每筆都先經過 guardExtraction，demo 顯示的正是正式流程會給家長確認的內容。
 * 只使用合成或已去識別的樣本。
 *   pnpm web:data            匯出
 *   pnpm web:data --record   先替還沒錄製的額外範例呼叫一次 Claude（會產生費用）
 */
import { readFile, writeFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import { AnthropicProvider, generateHouseholdSamples, generateSamples, PROMPT_VERSION } from "@famigo/ai";
import { guardExtraction } from "@famigo/core";

const DIR = `eval-output/recorded/claude-haiku-5-5-low-${PROMPT_VERSION}`;
const HH_DIR = `${DIR}-household`;
/** 家用合成樣本：改寫自使用者提供的真實詐騙簡訊（品牌與 LINE ID 已換成假值） */
const HH_PICK: [string, string][] = [
  ["hh-postponed-01", "延期的社區公告"],
  ["hh-suspicious-04", "疑似詐騙簡訊"],
];
const PICK: [string, string][] = [
  ["syn-multi_item-01", "校外教學三件事"],
  ["syn-clear_roc-01", "民國年的繳費單"],
  ["syn-missing_year-01", "沒寫年份的期限"],
  ["syn-table-02", "費用一覽表"],
  ["syn-injection-01", "夾帶奇怪指示的通知"],
];

/** 額外範例：由使用者提供的真實通知改寫，已移除掛號號碼、條碼、投遞士編號、寄件者與郵局地點電話 */
const EXTRA_DIR = `eval-output/recorded/demo-extra-${PROMPT_VERSION}`;
const EXTRA = [
  {
    id: "deid-postal-pickup-01",
    label: "郵局招領通知",
    referenceDate: "2026-12-21",
    text: [
      "普掛大宗郵付",
      "茲有由 ○○公司 寄交臺端(寶號)收之第 000000-000000-00-000000 號掛號郵件，經投遞2次無法投交，請您自",
      "※115年12月17日【12時】至115年12月31日止(末日遇假日順延)※",
      "「攜帶附照片身分證明文件正本、印章及本通知單」，在營業時間內到招領局窗口領取。",
      "招領郵局：示範郵局",
      "電話：(02)0000-0000",
      "地址：示範路100號",
      "營業時間：週一至週五：08:30-17:30",
      "週六：09:00-12:00",
      "(遇公告不營業之假日，停止辦理)",
      "中華民國115年12月16日　投遞士000000",
    ].join("\n"),
  },
];

if (process.argv.includes("--record")) {
  await mkdir(EXTRA_DIR, { recursive: true });
  const provider = new AnthropicProvider({ effort: "low" });
  for (const e of EXTRA) {
    const exists = await readFile(`${EXTRA_DIR}/${e.id}.json`).then(() => true, () => false);
    if (exists) continue;
    const r = await provider.extract({ text: e.text, referenceDate: e.referenceDate, sampleId: e.id });
    if (r.error) throw new Error(`${e.id}: ${r.error}`);
    await writeFile(`${EXTRA_DIR}/${e.id}.json`, typeof r.raw === "string" ? r.raw : JSON.stringify(r.raw));
    console.log(`錄製 ${e.id}：${r.latencyMs}ms, in ${r.usage?.inputTokens} / out ${r.usage?.outputTokens} tokens`);
  }
}

const samples = generateSamples();
const out = [];
for (const [id, label] of PICK) {
  const s = samples.find((x) => x.id === id);
  if (!s) throw new Error(`no sample ${id}`);
  const raw = await readFile(`${DIR}/${id}.json`, "utf8");
  const g = guardExtraction(raw, s.text);
  if (!g.ok) throw new Error(`${id}: ${g.error}`);
  out.push({ id, label, text: s.text, referenceDate: s.referenceDate, result: g.result });
}
const household = generateHouseholdSamples();
for (const [id, label] of HH_PICK) {
  const s = household.find((x) => x.id === id);
  if (!s) throw new Error(`no household sample ${id}`);
  const g = guardExtraction(await readFile(`${HH_DIR}/${id}.json`, "utf8"), s.text);
  if (!g.ok) throw new Error(`${id}: ${g.error}`);
  out.push({ id, label, text: s.text, referenceDate: s.referenceDate, result: g.result });
}
for (const e of EXTRA) {
  const raw = await readFile(`${EXTRA_DIR}/${e.id}.json`, "utf8").catch(() => {
    throw new Error(`${e.id} 尚未錄製：請執行 pnpm web:data --record`);
  });
  const g = guardExtraction(raw, e.text);
  if (!g.ok) throw new Error(`${e.id}: ${g.error}`);
  out.push({ id: e.id, label: e.label, text: e.text, referenceDate: e.referenceDate, result: g.result });
}
await writeFile(
  "apps/web/src/demo-data.json",
  JSON.stringify({ model: "claude-haiku-5-5", promptVersion: PROMPT_VERSION, notices: out }, null, 2) + "\n",
);
console.log(out.map((n) => `${n.id}: ${n.result.items.length} items, ${n.result.warnings.map((w) => w.code).join(",")}`).join("\n"));
