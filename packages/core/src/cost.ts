/**
 * docs/06 成本公式：
 * 成本 NTD = (input_tokens × input_rate + output_tokens × output_rate) / 1,000,000 × 匯率 + OCR/其他費用
 *
 * ⚠️ BLOCKER：以下費率為文件中的「純假設費率」，不是任何供應商的現行報價。
 * 實際模型名稱、費率、匯率與資料處理條款須在 G2 PoC 前由人工查核官方文件後替換。
 */
export interface Rate {
  /** USD per 1M input tokens */
  inputPerM: number;
  /** USD per 1M output tokens（含供應商實際計費的推理 token） */
  outputPerM: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  /** OCR 或其他每次費用（NTD） */
  extraNtd?: number;
}

export const HYPOTHETICAL_RATES = {
  verified: false as const,
  source: "docs/06-ai-cost.md 假設值",
  low: { inputPerM: 0.2, outputPerM: 1.2 } satisfies Rate,
  high: { inputPerM: 2, outputPerM: 10 } satisfies Rate,
  fxUsdToNtd: 32.5,
};

export function estimateCostNtd(u: Usage, rate: Rate, fxUsdToNtd: number): number {
  return ((u.inputTokens * rate.inputPerM + u.outputTokens * rate.outputPerM) / 1_000_000) * fxUsdToNtd + (u.extraNtd ?? 0);
}

/**
 * 低價/高價路由混合成本。
 * exclusive：比例 p 的請求只走高價；additive：比例 p 的請求在低價之後「額外」升級一次。
 */
export function blendedCostNtd(
  u: Usage,
  highShare: number,
  mode: "exclusive" | "additive",
  rates = HYPOTHETICAL_RATES,
): number {
  const lo = estimateCostNtd(u, rates.low, rates.fxUsdToNtd);
  const hi = estimateCostNtd(u, rates.high, rates.fxUsdToNtd);
  return mode === "exclusive" ? (1 - highShare) * lo + highShare * hi : lo + highShare * hi;
}

/** docs/09 Gate：平均分析成本 ≤ NT$0.10；壓力情境 NT$0.50。 */
export const COST_GATE_NTD = { target: 0.1, stress: 0.5 } as const;
