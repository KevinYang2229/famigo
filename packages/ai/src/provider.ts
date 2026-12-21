import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PromptInput } from "./prompt";

/**
 * Provider adapter（docs/04：避免鎖定模型）。只在 server/worker 使用，不可打包進 App。
 *
 * 已決策模型：claude-haiku-5-5（見 anthropic-provider.ts）。其他供應商實作此介面即可接入評估管線。
 */
export interface ProviderResult {
  /** 模型原始輸出（字串或已解析物件），交給 core.guardExtraction 驗證 */
  raw: unknown;
  model: string;
  latencyMs: number;
  usage?: {
    inputTokens: number;
    /** 含思考 token（依實際計費） */
    outputTokens: number;
    cacheCreationInputTokens?: number;
    cacheReadInputTokens?: number;
  };
  stopReason?: string;
  /** 檢查層比對依據用的原文（影像流程為 OCR 文字）；未提供時用輸入文字 */
  sourceText?: string;
  /** REFUSAL：安全分類器拒答；TRUNCATED：達 max_tokens；API_ERROR：呼叫失敗 */
  error?: "REFUSAL" | "TRUNCATED" | "API_ERROR";
}

export interface ExtractionProvider {
  readonly id: string;
  extract(input: PromptInput & { sampleId?: string }): Promise<ProviderResult>;
}

/**
 * 讀取預先錄製的模型輸出：<dir>/<sampleId>.json
 * 可選 <dir>/<sampleId>.meta.json：{ model, latencyMs, inputTokens, outputTokens }
 * 用於人工在供應商 console / 核准的 PoC 腳本跑完後，離線計分。
 */
export class RecordedProvider implements ExtractionProvider {
  readonly id: string;
  constructor(private dir: string) {
    this.id = `recorded:${dir}`;
  }
  async extract(input: PromptInput & { sampleId?: string }): Promise<ProviderResult> {
    if (!input.sampleId) throw new Error("RecordedProvider requires sampleId");
    const raw = await readFile(join(this.dir, `${input.sampleId}.json`), "utf8").catch(() => "");
    const meta = await readFile(join(this.dir, `${input.sampleId}.meta.json`), "utf8")
      .then((s) => JSON.parse(s) as Record<string, number | string>)
      .catch(() => ({}) as Record<string, number | string>);
    return {
      raw,
      model: String(meta.model ?? "unknown"),
      latencyMs: Number(meta.latencyMs ?? NaN),
      usage:
        meta.inputTokens != null
          ? {
              inputTokens: Number(meta.inputTokens),
              outputTokens: Number(meta.outputTokens ?? 0),
              cacheCreationInputTokens: Number(meta.cacheCreationInputTokens ?? 0),
              cacheReadInputTokens: Number(meta.cacheReadInputTokens ?? 0),
            }
          : undefined,
      stopReason: meta.stopReason != null ? String(meta.stopReason) : undefined,
      sourceText: await readFile(join(this.dir, `${input.sampleId}.transcript.txt`), "utf8").catch(() => undefined),
    };
  }
}
