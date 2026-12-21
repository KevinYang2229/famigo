import { describe, expect, it } from "vitest";
import { generateSamples, oracleOutput } from "./synthetic";
import { aggregate, scoreSample } from "./metrics";

describe("synthetic samples", () => {
  const samples = generateSamples();

  it("has exactly 100 deterministic samples with unique ids", () => {
    expect(samples).toHaveLength(100);
    expect(new Set(samples.map((s) => s.id)).size).toBe(100);
    expect(generateSamples()).toEqual(samples);
  });

  it("every expected evidence appears in the text", () => {
    for (const s of samples) for (const e of s.expected.items) expect(s.text).toContain(e.evidence);
  });

  it("all samples are synthetic", () => {
    expect(samples.every((s) => s.synthetic)).toBe(true);
  });

  it("oracle output passes guard and scores 100% (ground truth is self-consistent)", () => {
    const scores = samples.map((s) => scoreSample(s, oracleOutput(s)));
    const r = aggregate(scores);
    expect(r.jsonValidRate).toBe(1);
    expect(r.itemF1).toBe(1);
    expect(r.datePrecision).toBe(1);
    expect(r.dateRecall).toBe(1);
    expect(r.amountPrecision).toBe(1);
    expect(r.amountRecall).toBe(1);
    expect(r.ungroundedRate).toBe(0);
    expect(r.reviewRecall).toBe(1);
  });

  it("missing-year samples get MISSING_YEAR from the guard even if the model forgets", async () => {
    const { guardExtraction } = await import("@famigo/core");
    for (const s of samples.filter((x) => x.category === "missing_year")) {
      const out = oracleOutput(s);
      out.items.forEach((i) => (i.needsReview = false));
      const g = guardExtraction(out, s.text);
      if (!g.ok) throw new Error(s.id);
      expect(g.result.items.every((i) => i.needsReview)).toBe(true);
      expect(g.result.warnings.map((w) => w.code)).toContain("MISSING_YEAR");
    }
  });

  it("D-1: items whose date has no year are labeled with a blank date", async () => {
    const { findDateMentions, compactForParsing } = await import("@famigo/core");
    for (const s of samples)
      for (const e of s.expected.items) {
        const m = findDateMentions(compactForParsing(e.evidence));
        if (e.type !== "checklist" && m.length > 0 && m.every((x) => x.year === null)) expect(e.date, s.id).toBeNull();
      }
  });
});
