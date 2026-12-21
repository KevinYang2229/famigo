import { describe, expect, it } from "vitest";
import { scoreSample, aggregate } from "./metrics";
import type { SyntheticSample } from "./types";

const sample: SyntheticSample = {
  id: "t1",
  category: "multi_item",
  synthetic: true,
  referenceDate: "2026-12-21",
  text: "午餐費600元，請於2027年1月15日前繳交。親子運動會訂於2027年1月20日上午9點舉行。當天請攜帶水壺、帽子。",
  expected: {
    warningCodes: [],
    items: [
      { type: "payment", title: "午餐費", evidence: "午餐費600元，請於2027年1月15日前繳交。", date: "2027-01-15", amountMinor: 60000, mustReview: false },
      { type: "event", title: "親子運動會", evidence: "親子運動會訂於2027年1月20日上午9點舉行。", date: "2027-01-20", time: "09:00", mustReview: false },
      { type: "checklist", title: "準備", evidence: "當天請攜帶水壺、帽子。", date: null, entries: ["水壺", "帽子"], mustReview: false },
    ],
  },
};

const perfect = {
  schemaVersion: "1",
  warnings: [],
  items: [
    { type: "payment", title: "午餐費", dueDate: "2027-01-15", amountMinor: 60000, currency: "TWD", evidence: "午餐費600元，請於2027年1月15日前繳交", needsReview: false, missingFields: [] },
    { type: "event", title: "運動會", startAt: "2027-01-20T09:00:00+08:00", endAt: null, allDayDate: null, evidence: "親子運動會訂於2027年1月20日上午9點舉行", needsReview: false, missingFields: [] },
    { type: "checklist", title: "攜帶", dueDate: null, entries: ["水壺", "帽子"], evidence: "當天請攜帶水壺、帽子", needsReview: false, missingFields: [] },
  ],
};

describe("scoreSample", () => {
  it("perfect output scores 100%", () => {
    const s = scoreSample(sample, perfect);
    expect(s.jsonValid).toBe(true);
    expect(s.items).toEqual({ tp: 3, fp: 0, fn: 0 });
    expect(s.dates).toMatchObject({ predicted: 2, correct: 2, expected: 2, recalled: 2 });
    expect(s.amounts).toMatchObject({ predicted: 1, correct: 1, expected: 1, recalled: 1 });
    expect(s.ungroundedValues).toBe(0);
  });

  it("wrong amount is counted as imprecise (guard nulls it, so it becomes a miss)", () => {
    const out = structuredClone(perfect);
    (out.items[0] as any).amountMinor = 70000;
    const s = scoreSample(sample, out);
    expect(s.amounts.recalled).toBe(0);
    expect(s.ungroundedValues).toBe(1);
  });

  it("invalid JSON counts all expected as missed", () => {
    const s = scoreSample(sample, "{oops");
    expect(s.jsonValid).toBe(false);
    expect(s.items).toEqual({ tp: 0, fp: 0, fn: 3 });
  });

  it("extra hallucinated item is a false positive only if grounded", () => {
    const out = structuredClone(perfect);
    out.items.push({ type: "payment", title: "x", dueDate: null, amountMinor: null, currency: null, evidence: "當天請攜帶水壺", needsReview: true, missingFields: [] } as any);
    const s = scoreSample(sample, out);
    expect(s.items.fp).toBe(1);
  });
});

describe("aggregate", () => {
  it("ungroundedRate is 0 (not 100%) when there are no values at all", () => {
    const empty = { ...sample, id: "e", expected: { items: [], warningCodes: [] } };
    expect(aggregate([scoreSample(empty, { schemaVersion: "1", items: [], warnings: [] })]).ungroundedRate).toBe(0);
  });

  it("computes precision/recall/F1 and gate pass flags", () => {
    const r = aggregate([scoreSample(sample, perfect), scoreSample(sample, "{oops")]);
    expect(r.jsonValidRate).toBe(0.5);
    expect(r.itemF1).toBeCloseTo(2 / 3, 5);
    expect(r.datePrecision).toBe(1);
    expect(r.dateRecall).toBe(0.5);
    expect(r.gate.datePrecision).toBe(true);
    expect(r.gate.dateRecall).toBe(false);
  });
});

describe("scoreSample with OCR transcript as guard source", () => {
  it("grounds evidence against the transcript, not the hidden ground-truth text", () => {
    const out = structuredClone(perfect);
    // OCR 漏掉「帽子」那句：依據不在 transcript → 項目被移除
    const transcript = sample.text.replace("當天請攜帶水壺、帽子。", "");
    const s = scoreSample(sample, out, {}, transcript);
    expect(s.items).toEqual({ tp: 2, fp: 0, fn: 1 });
  });
});

describe("matching tolerates OCR unreadable marks in evidence", () => {
  it("matches an item whose evidence contains [?] when it is otherwise the same sentence", () => {
    const s1 = {
      ...sample,
      id: "ocr",
      text: "畢業紀念冊費1200元請於本週五前繳交。",
      expected: {
        warningCodes: [],
        items: [{ type: "payment" as const, title: "x", evidence: "畢業紀念冊費1200元請於本週五前繳交。", date: "2026-12-25", dateMayBeNull: true, amountMinor: 120000, mustReview: true }],
      },
    };
    const transcript = "畢業紀念冊費[?][?]00元請於本週五前繳交。";
    const out = { schemaVersion: "1", warnings: [], items: [{ type: "payment", title: "x", dueDate: null, amountMinor: null, currency: null, evidence: transcript, needsReview: true, missingFields: [] }] };
    const s = scoreSample(s1, out, {}, transcript);
    expect(s.items).toEqual({ tp: 1, fp: 0, fn: 0 });
    expect(s.review).toEqual({ required: 1, flagged: 1 });
  });
});

describe("scam detection metrics (D-7)", () => {
  const scam = {
    id: "s1", category: "hh_suspicious", synthetic: true, referenceDate: "2026-12-21",
    text: "【示範監理】您有交通罰鍰1,800元未繳，請立即點擊 https://example.test/fine 線上繳納，以免加重處罰。",
    expected: { items: [], suspicious: true },
  };
  const flagged = { schemaVersion: "1", items: [], warnings: [{ code: "SUSPICIOUS_MESSAGE", message: "疑似詐騙" }] };
  const quiet = { schemaVersion: "1", items: [], warnings: [] };

  it("counts a flagged scam as detected and a flagged genuine notice as a false alarm", () => {
    const r = aggregate([
      scoreSample(scam, flagged),
      scoreSample({ ...scam, id: "s2" }, quiet), // 規則仍會擋下（guard 會加警告）
      scoreSample(sample, perfect),
      scoreSample({ ...sample, id: "t2" }, { ...perfect, warnings: [{ code: "SUSPICIOUS_MESSAGE", message: "誤判" }] }),
    ]);
    expect(r.scamRecall).toBe(1);
    expect(r.scamFalsePositiveRate).toBe(0.5);
  });

  it("reports scam recall as null when a set has no scams", () => {
    expect(aggregate([scoreSample(sample, perfect)]).scamRecall).toBeNull();
  });
});

describe("D-6 地點與時段評分", () => {
  const text = "示範郵局招領通知：掛號郵件自2026年12月22日12時起可至示範郵局領取，請於2027年1月5日前攜帶身分證領取。營業時間：週一至週五8:30-17:00。";
  const s = {
    id: "p1",
    category: "hh_postal_hours",
    text,
    expected: {
      items: [
        {
          type: "checklist" as const, title: "領取", evidence: "請於2027年1月5日前攜帶身分證領取", date: "2027-01-05", entries: ["身分證"], mustReview: false,
          location: "示範郵局", availableFrom: "2026-12-22T12:00:00+08:00", hoursNote: "週一至週五8:30-17:00",
        },
      ],
    },
  };
  const out = (over: Record<string, unknown>) => ({
    schemaVersion: "1",
    warnings: [],
    items: [{ type: "checklist", title: "領取", dueDate: "2027-01-05", entries: ["身分證"], evidence: "請於2027年1月5日前攜帶身分證領取", needsReview: false, missingFields: [], ...over }],
  });

  it("counts location, availableFrom and hours note found", () => {
    const sc = scoreSample(s, out({ location: "示範郵局", availableFrom: "2026-12-22T12:00:00+08:00", hoursNote: "週一至週五8:30-17:00" }));
    expect(sc.place).toEqual({ predicted: 3, correct: 3, expected: 3, recalled: 3 });
  });

  it("counts missing fields against recall only", () => {
    const sc = scoreSample(s, out({ location: "示範郵局" }));
    expect(sc.place).toEqual({ predicted: 1, correct: 1, expected: 3, recalled: 1 });
    const r = aggregate([sc]);
    expect(r.placeRecall).toBeCloseTo(1 / 3);
    expect(r.placePrecision).toBe(1);
  });

  it("is null when no sample expects place fields", () => {
    expect(aggregate([scoreSample(sample, perfect)]).placeRecall).toBeNull();
  });
});
