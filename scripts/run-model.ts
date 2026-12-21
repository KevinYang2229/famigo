/**
 * 呼叫 Claude 擷取，把輸出錄到 eval-output/recorded/<run>/，再用 `pnpm eval --recorded <dir>` 計分。
 *
 *   pnpm model:run                          # 只估算成本，不呼叫 API
 *   pnpm model:run --confirm                # 合成文字 100 份
 *   pnpm model:run --mode image --confirm   # 合成影像（先 pnpm images:render）；--images <dir> 指定其他圖片組
 *   pnpm model:run --set household --confirm   # 家用通知合成樣本（30 份）
 *   pnpm model:run --real samples-private --confirm
 *                                           # 真實去識別樣本：有檔案走影像/PDF 流程，純文字走文字流程
 *   選項：--effort low|medium|high   --limit N   --concurrency N
 *
 * 真實樣本只能是已取得同意（含送交 AI 供應商處理）且去識別的資料；label.json 未標明者不會載入。
 */
import Anthropic from "@anthropic-ai/sdk";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  AnthropicImageProvider,
  AnthropicProvider,
  generateHouseholdSamples,
  generateSamples,
  loadRealSamples,
  OCR_PROMPT_VERSION,
  PROMPT_VERSION,
  type EvalSample,
  type ImageMediaType,
} from "@famigo/ai";
import { CLAUDE_HAIKU_5_5, claudeCostNtd, HYPOTHETICAL_RATES } from "@famigo/core";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const confirm = args.includes("--confirm");
const effort = (opt("effort") ?? "low") as "low" | "medium" | "high";
const limit = Number(opt("limit") ?? Infinity);
const concurrency = Number(opt("concurrency") ?? 4);
const fx = HYPOTHETICAL_RATES.fxUsdToNtd;
const realDir = opt("real");
const mode = (opt("mode") ?? "text") as "text" | "image";
const imagesDir = opt("images") ?? "eval-output/images";

/** 每份樣本要送的內容：文字，或檔案（圖片/PDF） */
type Job = { sample: EvalSample; file?: string; mediaType?: ImageMediaType; variant?: string };

async function loadJobs(): Promise<{ jobs: Job[]; runName: string }> {
  if (realDir) {
    const { samples, errors } = await loadRealSamples(realDir);
    for (const e of errors) console.warn(`略過 ${e.id}：${e.message}`);
    return {
      jobs: samples.map((s) => ({ sample: s, file: s.file, mediaType: s.mediaType, variant: s.category })),
      runName: `${CLAUDE_HAIKU_5_5.model}-${effort}-${PROMPT_VERSION}-${OCR_PROMPT_VERSION}-real`,
    };
  }
  if (opt("set") === "household") {
    return {
      jobs: generateHouseholdSamples().map((s) => ({ sample: s, variant: s.category })),
      runName: `${CLAUDE_HAIKU_5_5.model}-${effort}-${PROMPT_VERSION}-household`,
    };
  }
  const synthetic = generateSamples();
  if (mode === "image") {
    type Entry = { id: string; variant: string; file: string; mediaType: ImageMediaType };
    const manifest: Entry[] = JSON.parse(
      await readFile(`${imagesDir}/manifest.json`, "utf8").catch(() => {
        console.error(`找不到圖片 ${imagesDir}：請先執行 pnpm images:render`);
        process.exit(1);
      }),
    );
    return {
      jobs: manifest.map((m) => ({ sample: synthetic.find((s) => s.id === m.id)!, file: m.file, mediaType: m.mediaType, variant: m.variant })),
      runName: `${CLAUDE_HAIKU_5_5.model}-${effort}-${PROMPT_VERSION}-${OCR_PROMPT_VERSION}-${imagesDir.split("/").pop()}`,
    };
  }
  return { jobs: synthetic.map((s) => ({ sample: s })), runName: `${CLAUDE_HAIKU_5_5.model}-${effort}-${PROMPT_VERSION}` };
}

const { jobs: allJobs, runName } = await loadJobs();
const jobs = allJobs.slice(0, limit);
const fileJobs = jobs.filter((j) => j.file).length;

// 粗估：文字約 1100 in / 1500 out；影像另加一次 OCR（圖片約 1500 tokens、轉錄約 1500）
const est =
  (jobs.length - fileJobs) * claudeCostNtd({ inputTokens: 1100, outputTokens: 1500 }, CLAUDE_HAIKU_5_5, fx) +
  fileJobs * claudeCostNtd({ inputTokens: 3600, outputTokens: 3000 }, CLAUDE_HAIKU_5_5, fx);
console.log(`model=${CLAUDE_HAIKU_5_5.model} effort=${effort} source=${realDir ? `real:${realDir}` : mode} samples=${jobs.length}（檔案 ${fileJobs}）`);
console.log(`預估上限約 NT$${est.toFixed(2)}（未計快取折扣；匯率 ${fx} 為假設值）`);
if (realDir) console.log("⚠️ 真實樣本會送到 Anthropic API 處理；請確認提供者的同意涵蓋此用途。");
if (jobs.length === 0) process.exit(0);
if (!confirm) {
  console.log("dry run：加 --confirm 才會實際呼叫 API。");
  process.exit(0);
}

const provider = new AnthropicProvider({ effort });
const imageProvider = new AnthropicImageProvider({ effort });
const dir = `eval-output/recorded/${runName}`;
await mkdir(dir, { recursive: true });

let totalNtd = 0;
let done = 0;
const failures: string[] = [];
const queue = [...jobs];

async function worker() {
  for (let j = queue.shift(); j; j = queue.shift()) {
    const s = j.sample;
    try {
      let extra: Record<string, unknown> = { variant: j.variant };
      let r;
      if (j.file && j.mediaType) {
        const ir = await imageProvider.extractImage({ image: await readFile(j.file), mediaType: j.mediaType, referenceDate: s.referenceDate });
        if (ir.sourceText != null) await writeFile(`${dir}/${s.id}.transcript.txt`, ir.sourceText);
        extra = { ...extra, quality: ir.quality, ocrLatencyMs: ir.ocrLatencyMs, ocrUsage: ir.ocrUsage };
        r = ir;
      } else {
        r = await provider.extract({ text: s.text, referenceDate: s.referenceDate, sampleId: s.id });
      }
      const raw = typeof r.raw === "string" ? r.raw : JSON.stringify(r.raw);
      await writeFile(`${dir}/${s.id}.json`, raw);
      await writeFile(
        `${dir}/${s.id}.meta.json`,
        JSON.stringify({ model: r.model, latencyMs: r.latencyMs, stopReason: r.stopReason, error: r.error, ...r.usage, ...extra }),
      );
      if (r.usage) totalNtd += claudeCostNtd(r.usage, CLAUDE_HAIKU_5_5, fx);
      if (r.error) failures.push(`${s.id}: ${r.error}`);
    } catch (e) {
      // SDK 已自動重試 2 次；這裡只記錄，不再重試
      if (e instanceof Anthropic.AuthenticationError) {
        console.error("驗證失敗：請執行 `ant auth login` 或設定 ANTHROPIC_API_KEY");
        process.exit(1);
      } else if (e instanceof Anthropic.RateLimitError) failures.push(`${s.id}: RATE_LIMITED`);
      else if (e instanceof Anthropic.APIError) failures.push(`${s.id}: API_ERROR ${e.status}`);
      else if (e instanceof Anthropic.APIConnectionError) failures.push(`${s.id}: CONNECTION_ERROR`);
      else if (e instanceof Error && /^(PDF_|UNSUPPORTED_|PAYLOAD_)/.test(e.message)) failures.push(`${s.id}: ${e.message}`);
      else throw e;
    }
    done += 1;
    if (done % 10 === 0) console.log(`${done}/${jobs.length}  累計 NT$${totalNtd.toFixed(4)}`);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));

console.log(`完成 ${done} 筆，實際成本約 NT$${totalNtd.toFixed(4)}（平均 NT$${(totalNtd / done).toFixed(5)}/次）`);
if (failures.length) console.log("失敗：\n" + failures.join("\n"));
console.log(`下一步：pnpm eval --recorded ${dir}${realDir ? ` --real ${realDir}` : ""}`);
