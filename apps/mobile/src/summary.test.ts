import { describe, expect, it } from "vitest";
import type { ExtractionResult } from "@famigo/contracts";
import { summarize } from "./summary";

const base = { evidence: "e", needsReview: false, missingFields: [] };

describe("summarize (App 顯示整理結果)", () => {
  it("formats each type in plain Chinese", () => {
    const r: ExtractionResult = {
      schemaVersion: "1",
      warnings: [],
      items: [
        { ...base, type: "payment", title: "校外教學費", dueDate: "2027-03-24", amountMinor: 320000, currency: "TWD" },
        { ...base, type: "event", title: "接小孩下課（穿背心、戴安全帽）", startAt: "2026-12-22T16:30:00+08:00", endAt: null, allDayDate: null, location: "示範幼兒園", needsReview: true },
        { ...base, type: "checklist", title: "攜帶物品", dueDate: null, entries: ["彩色筆", "環保餐具"] },
      ],
    } as ExtractionResult;
    const s = summarize(r);
    expect(s.scam).toBe(false);
    expect(s.items[0]).toMatchObject({ typeLabel: "繳費", title: "校外教學費", lines: ["期限 2027/3/24", "NT$3,200"], review: false });
    expect(s.items[1]).toMatchObject({ typeLabel: "活動", title: "接小孩下課", tags: ["穿背心", "戴安全帽"], lines: ["2026/12/22 16:30", "地點：示範幼兒園"], review: true });
    expect(s.items[2]).toMatchObject({ typeLabel: "準備", tags: ["彩色筆", "環保餐具"], lines: [] });
  });

  it("flags a suspected scam and an empty result", () => {
    expect(summarize({ schemaVersion: "1", items: [], warnings: [{ code: "SUSPICIOUS_MESSAGE", message: "疑似詐騙" }] } as ExtractionResult)).toEqual({ scam: true, items: [] });
  });
});
