import { describe, expect, it } from "vitest";
import { findClockTime, resolveRelativeDay } from "./relative-day";

describe("resolveRelativeDay（D-12：今天／明天／後天依收到日期換算）", () => {
  it.each([
    ["今天下午4:30要接小孩下課", "2026-12-22"],
    ["今日請繳交", "2026-12-22"],
    ["今晚7點家長會", "2026-12-22"],
    ["明天請帶水壺", "2026-12-23"],
    ["明日截止", "2026-12-23"],
    ["後天早上集合", "2026-12-24"],
    ["大後天放假", "2026-12-25"],
  ])("%s → %s", (text, iso) => {
    expect(resolveRelativeDay(text, "2026-12-22")).toEqual(expect.objectContaining({ iso }));
  });

  it("crosses month and year ends with the receipt year", () => {
    expect(resolveRelativeDay("明天", "2026-12-31")!.iso).toBe("2027-01-01");
    expect(resolveRelativeDay("後天", "2027-02-27")!.iso).toBe("2027-03-01");
  });

  it("does not resolve week-based or vague words (still left for the parent)", () => {
    for (const t of ["本週五前繳交", "下週三集合", "下個月", "月底前", "週末", "近日內"]) expect(resolveRelativeDay(t, "2026-12-22")).toBeNull();
  });
});

describe("findClockTime", () => {
  it.each([
    ["今天下午4:30要接小孩", "16:30"],
    ["下午4點半集合", "16:30"],
    ["上午9時15分報到", "09:15"],
    ["早上8點校門口", "08:00"],
    ["晚上7點家長會", "19:00"],
    ["中午12:10用餐", "12:10"],
    ["傍晚5點", "17:00"],
    ["16:30放學", "16:30"],
    ["下午12點半", "12:30"],
  ])("%s → %s", (text, hhmm) => {
    expect(findClockTime(text)?.hhmm).toBe(hhmm);
  });

  it("ignores dates, money and invalid times", () => {
    for (const t of ["12/24集合", "繳交350元", "25:00", "第3點注意事項", "請攜帶2點"]) expect(findClockTime(t)).toBeNull();
  });
});
