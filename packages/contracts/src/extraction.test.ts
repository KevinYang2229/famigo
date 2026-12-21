import { describe, expect, it } from "vitest";
import { ExtractionResultSchema, EXTRACTION_SCHEMA_VERSION } from "./extraction";

const docExample = {
  schemaVersion: "1",
  items: [
    {
      type: "payment",
      title: "校外教學費",
      dueDate: "2026-12-23",
      amountMinor: 35000,
      currency: "TWD",
      evidence: "12月23日前繳交350元",
      needsReview: true,
      missingFields: [],
    },
  ],
  warnings: [],
};

describe("ExtractionResultSchema (docs/06 結構化輸出)", () => {
  it("accepts the documented example verbatim", () => {
    expect(ExtractionResultSchema.parse(docExample)).toEqual(docExample);
    expect(EXTRACTION_SCHEMA_VERSION).toBe("1");
  });

  it("rejects fields outside the schema (禁止 schema 外欄位)", () => {
    const bad = structuredClone(docExample) as any;
    bad.items[0].payNow = true;
    expect(ExtractionResultSchema.safeParse(bad).success).toBe(false);
    const badRoot = { ...docExample, extra: 1 };
    expect(ExtractionResultSchema.safeParse(badRoot).success).toBe(false);
  });

  it("allows null for unknown date/amount (缺值回 null)", () => {
    const r = structuredClone(docExample) as any;
    r.items[0].dueDate = null;
    r.items[0].amountMinor = null;
    r.items[0].missingFields = ["dueDate", "amountMinor"];
    expect(ExtractionResultSchema.safeParse(r).success).toBe(true);
  });

  it("requires integer minor units and ISO dates", () => {
    const r = structuredClone(docExample) as any;
    r.items[0].amountMinor = 350.5;
    expect(ExtractionResultSchema.safeParse(r).success).toBe(false);
    r.items[0].amountMinor = 35000;
    r.items[0].dueDate = "12/23";
    expect(ExtractionResultSchema.safeParse(r).success).toBe(false);
    r.items[0].dueDate = "2026-02-30";
    expect(ExtractionResultSchema.safeParse(r).success).toBe(false);
  });

  it("requires non-empty evidence", () => {
    const r = structuredClone(docExample) as any;
    r.items[0].evidence = "";
    expect(ExtractionResultSchema.safeParse(r).success).toBe(false);
  });

  it("supports event and checklist items", () => {
    const r = {
      schemaVersion: "1",
      items: [
        {
          type: "event",
          title: "校外教學",
          startAt: "2026-12-24T08:00:00+08:00",
          endAt: null,
          allDayDate: null,
          evidence: "12月24日上午8點校門口集合",
          needsReview: true,
          missingFields: ["endAt"],
        },
        {
          type: "checklist",
          title: "校外教學準備",
          dueDate: "2026-12-24",
          entries: ["水壺", "餐盒", "雨具"],
          evidence: "請攜帶水壺、餐盒、雨具",
          needsReview: false,
          missingFields: [],
        },
      ],
      warnings: [{ code: "MISSING_YEAR", message: "原文未寫年份", evidence: "12月24日" }],
    };
    expect(ExtractionResultSchema.safeParse(r).success).toBe(true);
  });

  it("accepts a suspected-scam warning with no items (D-7)", () => {
    const r = {
      schemaVersion: "1",
      items: [],
      warnings: [{ code: "SUSPICIOUS_MESSAGE", message: "要求點連結輸入密碼，疑似詐騙", evidence: "點擊連結輸入卡號與密碼" }],
    };
    expect(ExtractionResultSchema.safeParse(r).success).toBe(true);
  });

  it("rejects datetimes without explicit offset (時區不可隱含)", () => {
    const r = {
      schemaVersion: "1",
      items: [
        { type: "event", title: "x", startAt: "2026-12-24T08:00:00", endAt: null, allDayDate: null, evidence: "x", needsReview: false, missingFields: [] },
      ],
      warnings: [],
    };
    expect(ExtractionResultSchema.safeParse(r).success).toBe(false);
  });
});
