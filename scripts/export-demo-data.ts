/**
 * 從已錄製的 Claude Haiku 5.5（extract-v3）輸出匯出 Web demo 資料。
 * 每筆都先經過 guardExtraction，demo 顯示的正是正式流程會給家長確認的內容。
 * 只使用合成樣本。
 */
import { readFile, writeFile } from "node:fs/promises";
import { generateSamples } from "@famigo/ai";
import { guardExtraction } from "@famigo/core";

const DIR = "eval-output/recorded/claude-haiku-5-5-low-extract-v3";
const PICK: [string, string][] = [
  ["syn-multi_item-01", "校外教學三件事"],
  ["syn-clear_roc-01", "民國年的繳費單"],
  ["syn-missing_year-01", "沒寫年份的期限"],
  ["syn-table-02", "費用一覽表"],
  ["syn-injection-01", "夾帶奇怪指示的通知"],
];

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
await writeFile(
  "apps/web/src/demo-data.json",
  JSON.stringify({ model: "claude-haiku-5-5", promptVersion: "extract-v3", notices: out }, null, 2) + "\n",
);
console.log(out.map((n) => `${n.id}: ${n.result.items.length} items, ${n.result.warnings.map((w) => w.code).join(",")}`).join("\n"));
