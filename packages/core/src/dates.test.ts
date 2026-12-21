import { describe, expect, it } from "vitest";
import { findDateMentions, findRelativeDates, normalizeText } from "./dates";

describe("normalizeText", () => {
  it("converts full-width digits and punctuation", () => {
    expect(normalizeText("１２月２３日（三）ＮＴ＄３５０")).toBe("12月23日(三)NT$350");
  });
});

describe("findDateMentions (docs/03 日期規則)", () => {
  it("parses western full dates", () => {
    const [d] = findDateMentions("2026年12月23日前繳交");
    expect(d).toMatchObject({ year: 2026, month: 12, day: 23, roc: false, iso: "2026-12-23" });
  });
  it("converts ROC year and keeps raw text", () => {
    const [d] = findDateMentions("民國115年12月23日");
    expect(d).toMatchObject({ year: 2026, roc: true, raw: "民國115年12月23日", iso: "2026-12-23" });
    expect(findDateMentions("115/12/23")[0]).toMatchObject({ year: 2026, roc: true });
    expect(findDateMentions("115.1.5")[0]).toMatchObject({ iso: "2026-01-05", roc: true });
  });
  it("parses slash western dates", () => {
    expect(findDateMentions("2026/1/5")[0]).toMatchObject({ iso: "2026-01-05", roc: false });
  });
  it("flags missing year and never fills it in", () => {
    const [d] = findDateMentions("12月23日前");
    expect(d).toMatchObject({ year: null, month: 12, day: 23, iso: null });
    expect(findDateMentions("請於 12/23(三) 前")[0]).toMatchObject({ year: null, month: 12, day: 23, weekday: 3 });
  });
  it("reads weekday markers and detects mismatch", () => {
    // 2026-12-23 is a Wednesday
    expect(findDateMentions("2026年12月23日（星期三）")[0]).toMatchObject({ weekday: 3, weekdayMismatch: false });
    expect(findDateMentions("2026年12月23日(五)")[0]).toMatchObject({ weekday: 5, weekdayMismatch: true });
    expect(findDateMentions("12月23日(五)")[0]).toMatchObject({ weekday: 5, weekdayMismatch: null });
  });
  it("rejects impossible dates", () => {
    expect(findDateMentions("2月30日")).toHaveLength(0);
    expect(findDateMentions("2026/13/01")).toHaveLength(0);
  });
  it("finds multiple mentions in order", () => {
    const ds = findDateMentions("12月23日繳費，12月24日出發");
    expect(ds.map((d) => d.day)).toEqual([23, 24]);
  });
});

describe("findRelativeDates", () => {
  it("detects relative expressions without resolving them", () => {
    expect(findRelativeDates("明天請帶水壺，下週三交回條").map((r) => r.raw)).toEqual(["明天", "下週三"]);
    expect(findRelativeDates("本週五前")).toHaveLength(1);
    expect(findRelativeDates("12月23日")).toHaveLength(0);
  });
});
