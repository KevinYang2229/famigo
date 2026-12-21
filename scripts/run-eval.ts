/**
 * 用法：
 *   pnpm eval                       # oracle：驗證評估管線本身（應為 100%）
 *   pnpm eval --recorded <dir>      # 對錄製的模型輸出計分（<dir>/<sampleId>.json）
 *   pnpm eval --set household [--recorded <dir>]          # 家用通知合成樣本（30 份）
 *   pnpm eval --recorded <dir> --real samples-private   # 用真實樣本的人工標註計分
 *   加 --rate-high 以高價假設費率估成本
 * 不會呼叫任何付費 API。
 */
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { aggregate, charErrorRate, generateHouseholdSamples, generateSamples, loadRealSamples, oracleOutput, RecordedProvider, scoreSample, type EvalSample, type SampleScore } from "@famigo/ai";
import { CLAUDE_RATE_CARDS, claudeCostNtd, estimateCostNtd, HYPOTHETICAL_RATES } from "@famigo/core";

const args = process.argv.slice(2);
const recIdx = args.indexOf("--recorded");
const recordedDir = recIdx >= 0 ? args[recIdx + 1] : undefined;
const rate = args.includes("--rate-high") ? HYPOTHETICAL_RATES.high : HYPOTHETICAL_RATES.low;

const realIdx = args.indexOf("--real");
const realDir = realIdx >= 0 ? args[realIdx + 1] : undefined;
const setIdx = args.indexOf("--set");
const set = setIdx >= 0 ? args[setIdx + 1] : "school";
const samples: EvalSample[] = realDir
  ? (await loadRealSamples(realDir)).samples
  : set === "household"
    ? generateHouseholdSamples()
    : generateSamples();
const scores: SampleScore[] = [];
const variantOf: Record<string, string> = {};
const provider = recordedDir ? new RecordedProvider(recordedDir) : null;

for (const s of samples) {
  // 錄製目錄只含部分樣本時（如影像壓力組），只計已錄製者
  if (recordedDir && !(await access(`${recordedDir}/${s.id}.json`).then(() => true, () => false))) continue;
  if (!provider) {
    if (realDir) throw new Error("--real 需搭配 --recorded");
    scores.push(scoreSample(s, oracleOutput(s as ReturnType<typeof generateSamples>[number])));
    continue;
  }
  const r = await provider.extract({ text: s.text, referenceDate: s.referenceDate, sampleId: s.id });
  const meta = await readFile(`${recordedDir}/${s.id}.meta.json`, "utf8").then(JSON.parse).catch(() => ({}));
  if (meta.variant) variantOf[s.id] = meta.variant;
  scores.push(
    scoreSample(s, r.raw, {
      cer: r.sourceText != null && s.text ? charErrorRate(s.text, r.sourceText) : undefined,
      latencyMs: Number.isFinite(r.latencyMs) ? r.latencyMs : undefined,
      costNtd: !r.usage
        ? undefined
        : CLAUDE_RATE_CARDS[r.model]
          ? claudeCostNtd(r.usage, CLAUDE_RATE_CARDS[r.model]!, HYPOTHETICAL_RATES.fxUsdToNtd)
          : estimateCostNtd(r.usage, rate, HYPOTHETICAL_RATES.fxUsdToNtd),
    }, r.sourceText),
  );
}

const report = aggregate(scores);
const byCategory: Record<string, ReturnType<typeof aggregate>> = {};
for (const cat of new Set(scores.map((s) => s.category))) byCategory[cat] = aggregate(scores.filter((s) => s.category === cat));
const byVariant: Record<string, ReturnType<typeof aggregate>> = {};
for (const v of new Set(Object.values(variantOf))) byVariant[v] = aggregate(scores.filter((s) => variantOf[s.id] === v));

const name = provider ? provider.id.replace(/[^\w.-]+/g, "_") : "oracle";
await mkdir("eval-output", { recursive: true });
await writeFile(
  `eval-output/report-${name}.json`,
  JSON.stringify({ provider: name, costRatesVerified: HYPOTHETICAL_RATES.verified, report, byCategory, byVariant, scores }, null, 2),
);

const pct = (x: number | null) => (x == null ? "n/a" : `${(x * 100).toFixed(1)}%`);
console.log(`provider: ${name}  samples: ${report.samples}`);
console.table({
  jsonValidRate: { value: pct(report.jsonValidRate), pass: report.gate.jsonValidRate },
  itemF1: { value: pct(report.itemF1), pass: report.gate.itemF1 },
  datePrecision: { value: pct(report.datePrecision), pass: report.gate.datePrecision },
  dateRecall: { value: pct(report.dateRecall), pass: report.gate.dateRecall },
  amountPrecision: { value: pct(report.amountPrecision), pass: report.gate.amountPrecision },
  amountRecall: { value: pct(report.amountRecall), pass: report.gate.amountRecall },
  ungroundedRate: { value: pct(report.ungroundedRate), pass: report.gate.ungroundedRate },
  reviewRecall: { value: pct(report.reviewRecall), pass: "(info)" },
  latencyP95Ms: { value: report.latencyP95Ms ?? "n/a", pass: report.gate.latencyP95Ms ?? "n/a" },
  avgCostNtd: { value: report.avgCostNtd?.toFixed(4) ?? "n/a", pass: report.gate.avgCostNtd ?? "n/a" },
  avgCer: { value: pct(report.avgCer), pass: "(info)" },
  scamRecall: { value: pct(report.scamRecall), pass: "(info)" },
  scamFalsePositiveRate: { value: pct(report.scamFalsePositiveRate), pass: "(info)" },
  placePrecision: { value: pct(report.placePrecision), pass: "(info)" },
  placeRecall: { value: pct(report.placeRecall), pass: "(info)" },
});
if (Object.keys(byVariant).length) {
  console.table(
    Object.fromEntries(
      Object.entries(byVariant).map(([v, a]) => [
        v,
        { CER: pct(a.avgCer), itemF1: pct(a.itemF1), datePrec: pct(a.datePrecision), dateRecall: pct(a.dateRecall), amountRecall: pct(a.amountRecall), ungrounded: pct(a.ungroundedRate) },
      ]),
    ),
  );
}
console.warn(provider ? "⚠️ Claude 模型依官方價目表計價；匯率 32.5 為假設值。" : "⚠️ 成本使用 docs/06 假設費率，非實際報價。");
