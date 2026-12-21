import { describe, expect, it } from "vitest";
import { findAmounts, formatTwd } from "./amounts";

describe("findAmounts", () => {
  it("parses common TWD forms into minor units", () => {
    expect(findAmounts("繳交350元").map((a) => a.minor)).toEqual([35000]);
    expect(findAmounts("NT$1,200").map((a) => a.minor)).toEqual([120000]);
    expect(findAmounts("新臺幣 2,500 元整").map((a) => a.minor)).toEqual([250000]);
    expect(findAmounts("費用＄８００").map((a) => a.minor)).toEqual([80000]);
  });
  it("ignores numbers that are not money", () => {
    expect(findAmounts("12月23日上午8點，3年2班")).toEqual([]);
  });
  it("finds several amounts", () => {
    expect(findAmounts("午餐費600元、保險費120元").map((a) => a.minor)).toEqual([60000, 12000]);
  });
});

describe("formatTwd", () => {
  it("displays minor units as NT$", () => {
    expect(formatTwd(35000)).toBe("NT$350");
    expect(formatTwd(120050)).toBe("NT$1,200.5");
  });
});
