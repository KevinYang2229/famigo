import { describe, expect, it } from "vitest";
import { estimateCostNtd, blendedCostNtd, HYPOTHETICAL_RATES } from "./cost";

describe("cost formula (docs/06 表格須可重現)", () => {
  const { low, high, fxUsdToNtd } = HYPOTHETICAL_RATES;
  it("single document", () => {
    expect(estimateCostNtd({ inputTokens: 3000, outputTokens: 800 }, low, fxUsdToNtd)).toBeCloseTo(0.0507, 4);
    expect(estimateCostNtd({ inputTokens: 3000, outputTokens: 800 }, high, fxUsdToNtd)).toBeCloseTo(0.455, 4);
  });
  it("100 documents / household month", () => {
    expect(estimateCostNtd({ inputTokens: 300000, outputTokens: 80000 }, low, fxUsdToNtd)).toBeCloseTo(5.07, 2);
    expect(estimateCostNtd({ inputTokens: 224000, outputTokens: 58200 }, high, fxUsdToNtd)).toBeCloseTo(33.48, 1);
  });
  it("90/10 routing: exclusive vs additive escalation", () => {
    const u = { inputTokens: 3000, outputTokens: 800 };
    expect(blendedCostNtd(u, 0.1, "exclusive")).toBeCloseTo(0.09113, 4);
    expect(blendedCostNtd(u, 0.1, "additive")).toBeCloseTo(0.0962, 4);
  });
  it("adds OCR/other costs and marks rates unverified", () => {
    expect(estimateCostNtd({ inputTokens: 0, outputTokens: 0, extraNtd: 0.02 }, low, fxUsdToNtd)).toBeCloseTo(0.02, 6);
    expect(HYPOTHETICAL_RATES.verified).toBe(false);
  });
});
