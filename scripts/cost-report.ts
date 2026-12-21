import { blendedCostNtd, COST_GATE_NTD, estimateCostNtd, HYPOTHETICAL_RATES as R } from "@famigo/core";

const rows = [
  ["單次文件", 3000, 800],
  ["100 次文件", 300000, 80000],
  ["每家庭每月 104 次混合", 224000, 58200],
] as const;

console.table(
  Object.fromEntries(
    rows.map(([n, i, o]) => [
      n,
      {
        input: i,
        output: o,
        lowNtd: +estimateCostNtd({ inputTokens: i, outputTokens: o }, R.low, R.fxUsdToNtd).toFixed(4),
        highNtd: +estimateCostNtd({ inputTokens: i, outputTokens: o }, R.high, R.fxUsdToNtd).toFixed(4),
      },
    ]),
  ),
);
const u = { inputTokens: 3000, outputTokens: 800 };
console.log("90/10 互斥路由:", blendedCostNtd(u, 0.1, "exclusive").toFixed(5), "NTD");
console.log("90/10 額外升級:", blendedCostNtd(u, 0.1, "additive").toFixed(5), "NTD");
console.log(`Gate 目標 ≤ NT$${COST_GATE_NTD.target}，壓力 NT$${COST_GATE_NTD.stress}`);
console.warn(`⚠️ verified=${R.verified}：${R.source}，PoC 前須查核官方費率。`);
