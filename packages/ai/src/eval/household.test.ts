import { describe, expect, it } from "vitest";
import { generateHouseholdSamples } from "./household";
import { aggregate, scoreSample } from "./metrics";
import { oracleOutput } from "./synthetic";
import type { SyntheticSample } from "./types";

const samples = generateHouseholdSamples();
const WD = "日一二三四五六";

describe("household samples (D-5 家用通知)", () => {
  it("has 57 samples across 13 categories with unique ids, 16 of them scams", () => {
    expect(samples).toHaveLength(57);
    expect(new Set(samples.map((s) => s.id)).size).toBe(57);
    expect(new Set(samples.map((s) => s.category)).size).toBe(13);
    expect(samples.filter((s) => s.expected.suspicious)).toHaveLength(16);
  });

  it("labels every scam with no items and every genuine notice as not suspicious", () => {
    for (const s of samples) {
      if (s.category === "hh_suspicious") expect(s.expected, s.id).toEqual({ items: [], suspicious: true });
      else expect(s.expected.suspicious, s.id).toBeUndefined();
    }
  });

  it("every expected evidence appears verbatim in the text", () => {
    for (const s of samples) for (const e of s.expected.items) expect(s.text, s.id).toContain(e.evidence);
  });

  it("stated weekdays match the labeled dates", () => {
    for (const s of samples)
      for (const e of s.expected.items) {
        const m = /[（(]([日一二三四五六])[)）]/.exec(e.evidence);
        if (m && e.date) expect(WD[new Date(`${e.date}T00:00:00Z`).getUTCDay()], s.id).toBe(m[1]);
      }
  });

  it("uses only fictional organizations and placeholder numbers", () => {
    for (const s of samples) {
      expect(s.text, s.id).not.toMatch(/https?:\/\/(?!example\.test)/);
      expect(s.text, s.id).toMatch(/示範|範例|115年度|【/);
    }
  });

  it("scores 100% when the output equals the labels (oracle)", () => {
    const r = aggregate(samples.map((s) => scoreSample(s, oracleOutput(s as unknown as SyntheticSample))));
    expect(r.itemF1).toBe(1);
    expect(r.placePrecision).toBe(1); // D-6
    expect(r.placeRecall).toBe(1);
    expect(r.ungroundedRate).toBe(0);
  });

  it("D-1: items whose date has no year are labeled with a blank date", async () => {
    const { findDateMentions, compactForParsing } = await import("@famigo/core");
    for (const s of samples)
      for (const e of s.expected.items) {
        const m = findDateMentions(compactForParsing(e.evidence));
        if (e.type !== "checklist" && m.length > 0 && m.every((x) => x.year === null)) expect(e.date, s.id).toBeNull();
      }
  });

  it("D-8: postponed notices expect a waiting-for-new-date item with no date", () => {
    const ps = samples.filter((s) => s.category === "hh_postponed");
    expect(ps).toHaveLength(3);
    for (const s of ps) {
      expect(s.expected.items).toHaveLength(1);
      expect(s.expected.items[0]!.date).toBeNull();
      expect(s.expected.items[0]!.mustReview).toBe(true);
    }
  });

  it("D-6: location and hours labels appear verbatim; a yearless start date is labeled blank", () => {
    const labeled = samples.flatMap((s) => s.expected.items.map((e) => ({ s, e })));
    for (const { s, e } of labeled) {
      if (e.location) expect(s.text, s.id).toContain(e.location);
      if (e.hoursNote) expect(s.text, s.id).toContain(e.hoursNote);
    }
    const ph = samples.filter((s) => s.category === "hh_postal_hours");
    expect(ph).toHaveLength(3);
    expect(ph.map((s) => s.expected.items[0]!.availableFrom)).toEqual(["2026-12-22T12:00:00+08:00", "2027-01-04T09:00:00+08:00", null]);
  });
});
