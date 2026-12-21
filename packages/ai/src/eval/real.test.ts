import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RealLabelSchema, loadRealSamples } from "./real";

const label = {
  id: "r001",
  referenceDate: "2026-12-21",
  consent: true,
  deidentified: true,
  source: "photo",
  file: "notice.jpg",
  transcript: "示範通知：午餐費600元，1月15日前繳交。",
  expected: {
    items: [{ type: "payment", title: "午餐費", evidence: "午餐費600元，1月15日前繳交", date: "2027-01-15", amountMinor: 60000, mustReview: true }],
  },
};

describe("RealLabelSchema", () => {
  it("accepts a complete label", () => {
    expect(RealLabelSchema.safeParse(label).success).toBe(true);
  });
  it("refuses samples without consent or de-identification", () => {
    expect(RealLabelSchema.safeParse({ ...label, consent: false }).success).toBe(false);
    expect(RealLabelSchema.safeParse({ ...label, deidentified: false }).success).toBe(false);
  });
  it("requires a file for photo/screenshot/pdf and a transcript for text", () => {
    expect(RealLabelSchema.safeParse({ ...label, file: undefined }).success).toBe(false);
    expect(RealLabelSchema.safeParse({ ...label, source: "text", file: undefined, transcript: undefined }).success).toBe(false);
  });
});

describe("loadRealSamples", () => {
  it("loads labelled folders and reports invalid ones without loading them", async () => {
    const root = await mkdtemp(join(tmpdir(), "famigo-real-"));
    await mkdir(join(root, "r001"));
    await writeFile(join(root, "r001", "label.json"), JSON.stringify(label));
    await writeFile(join(root, "r001", "notice.jpg"), "x");
    await mkdir(join(root, "r002"));
    await writeFile(join(root, "r002", "label.json"), JSON.stringify({ ...label, id: "r002", consent: false }));
    await mkdir(join(root, "r003"));
    await writeFile(join(root, "r003", "label.json"), JSON.stringify({ ...label, id: "r003", file: "missing.jpg" }));

    const { samples, errors } = await loadRealSamples(root);
    expect(samples.map((s) => s.id)).toEqual(["r001"]);
    expect(samples[0]).toMatchObject({ synthetic: false, category: "photo", mediaType: "image/jpeg", text: label.transcript });
    expect(errors.map((e) => e.id).sort()).toEqual(["r002", "r003"]);
  });
});
