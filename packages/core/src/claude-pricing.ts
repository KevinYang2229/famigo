/**
 * Claude 定價卡（USD / 1M tokens）。
 * 來源：Anthropic claude-api 參考的模型價目表（快取日期 2026-11-03）。
 * ⚠️ 正式依此編列預算前，請再到 Anthropic 官方 Pricing 頁核對一次。
 */
export interface ClaudeRateCard {
  model: string;
  source: string;
  /** 提示長度（input + cache write + cache read）≤ 門檻時的費率 */
  standard: { inputPerM: number; outputPerM: number };
  /** 提示長度超過門檻時的費率；沒有分段的模型與 standard 相同 */
  longPrompt: { inputPerM: number; outputPerM: number };
  longPromptThresholdTokens: number;
  /** 相對 input 費率的倍數 */
  cacheWrite5mMultiplier: number;
  cacheReadMultiplier: number;
}

export const CLAUDE_HAIKU_5_5: ClaudeRateCard = {
  model: "claude-haiku-5-5",
  source: "Anthropic model price table, cached 2026-11-03",
  standard: { inputPerM: 0.1, outputPerM: 0.5 },
  longPrompt: { inputPerM: 0.5, outputPerM: 2.5 },
  longPromptThresholdTokens: 100_000,
  cacheWrite5mMultiplier: 1.25,
  cacheReadMultiplier: 0.1,
};

export const CLAUDE_RATE_CARDS: Record<string, ClaudeRateCard> = {
  [CLAUDE_HAIKU_5_5.model]: CLAUDE_HAIKU_5_5,
};

export interface ClaudeUsage {
  inputTokens: number;
  /** 含思考 token；依實際計費 */
  outputTokens: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
}

export function claudeCostUsd(u: ClaudeUsage, card: ClaudeRateCard): number {
  const write = u.cacheCreationInputTokens ?? 0;
  const read = u.cacheReadInputTokens ?? 0;
  const promptTokens = u.inputTokens + write + read;
  const r = promptTokens > card.longPromptThresholdTokens ? card.longPrompt : card.standard;
  return (
    (u.inputTokens * r.inputPerM +
      write * r.inputPerM * card.cacheWrite5mMultiplier +
      read * r.inputPerM * card.cacheReadMultiplier +
      u.outputTokens * r.outputPerM) /
    1_000_000
  );
}

export function claudeCostNtd(u: ClaudeUsage, card: ClaudeRateCard, fxUsdToNtd: number): number {
  return claudeCostUsd(u, card) * fxUsdToNtd;
}
