import { describe, expect, it } from "vitest";
import { charErrorRate } from "./cer";

describe("charErrorRate", () => {
  it("is 0 for identical text, ignoring whitespace and full-width differences", () => {
    expect(charErrorRate("繳費 350元\n12月23日", "繳費３５０元12月23日")).toBe(0);
  });
  it("counts substitutions, insertions and deletions over reference length", () => {
    expect(charErrorRate("abcd", "abxd")).toBeCloseTo(0.25);
    expect(charErrorRate("abcd", "abc")).toBeCloseTo(0.25);
    expect(charErrorRate("abcd", "abcde")).toBeCloseTo(0.25);
  });
  it("is 1 for an empty hypothesis", () => {
    expect(charErrorRate("abcd", "")).toBe(1);
  });
});
