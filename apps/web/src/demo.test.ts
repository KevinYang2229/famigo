import { describe, expect, it } from "vitest";
import data from "./demo-data.json";
import { draftsFrom, evidenceRanges, groupTasks, hintsFor, toTask, type Task } from "./demo";
import type { ExtractionResult } from "@famigo/contracts";

const notice = (id: string) => data.notices.find((n) => n.id === id)!;
const result = (id: string) => notice(id).result as ExtractionResult;

describe("hintsFor", () => {
  it("asks to confirm the year when the source had none", () => {
    const r = result("syn-missing_year-01");
    const hints = hintsFor(r.items[0]!, r.warnings);
    expect(hints).toContainEqual({ tone: "review", text: "原文沒寫年份，先填了最近的日期，請確認年份" });
  });
  it("tells that the ROC year was converted, as info", () => {
    const r = result("syn-clear_roc-01");
    expect(hintsFor(r.items[0]!, r.warnings)).toContainEqual({ tone: "info", text: "原文是民國年，已換成西元" });
  });
  it("asks for a date when the item has none", () => {
    const r = result("syn-multi_item-01");
    const checklist = r.items.find((i) => i.type === "checklist")!;
    expect(hintsFor(checklist, r.warnings).map((h) => h.text)).toContain("原文沒有明確日期，需要的話請自己填");
  });
  it("does not repeat the same hint", () => {
    const r = result("syn-missing_year-01");
    const texts = hintsFor(r.items[0]!, r.warnings).map((h) => h.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe("hintsFor ambiguous dates", () => {
  it("explains a deadline that may be postponed", () => {
    const n = notice("deid-postal-pickup-01");
    const r = n.result as ExtractionResult;
    expect(hintsFor(r.items[0]!, r.warnings).map((h) => h.text)).toContain("期限可能會變動（例如遇假日順延），請確認");
  });
});

describe("evidenceRanges", () => {
  it("locates each evidence in the notice text", () => {
    const n = notice("syn-multi_item-01");
    const ranges = evidenceRanges(n.text, (n.result as ExtractionResult).items.map((i) => i.evidence));
    expect(ranges).toHaveLength(3);
    for (const r of ranges) expect(n.text.slice(r.start, r.end)).toBe((n.result as ExtractionResult).items[r.index]!.evidence);
  });

  it("matches evidence across line breaks the model wrote as spaces", () => {
    const ranges = evidenceRanges("截止日為12月31日止\n請攜帶印章。", ["12月31日止 請攜帶印章"]);
    expect(ranges).toEqual([{ index: 0, start: 4, end: 17 }]);
  });

  it("highlights every item of every demo notice", () => {
    for (const n of data.notices) {
      const items = (n.result as ExtractionResult).items;
      expect(evidenceRanges(n.text, items.map((i) => i.evidence)), n.id).toHaveLength(items.length);
    }
  });
});

describe("toTask and groupTasks", () => {
  const today = "2026-12-21";
  it("keeps edited values and never invents a date", () => {
    const [d] = draftsFrom(result("syn-multi_item-01"));
    const t = toTask({ ...d!, title: "改過的標題", date: "2026-12-24", amountMinor: 100 });
    expect(t).toMatchObject({ title: "改過的標題", date: "2026-12-24", amountMinor: 100, done: false });
    const checklist = draftsFrom(result("syn-multi_item-01"))[2]!;
    expect(toTask(checklist).date).toBeNull();
  });
  it("groups into overdue, next 7 days, later and undated", () => {
    const mk = (date: string | null): Task => ({ id: date ?? "x", title: "t", type: "payment", date, time: null, amountMinor: null, entries: [], done: false });
    const g = groupTasks([mk("2026-12-20"), mk("2026-12-21"), mk("2026-12-28"), mk("2026-12-29"), mk(null)], today);
    expect(g.overdue.map((t) => t.date)).toEqual(["2026-12-20"]);
    expect(g.soon.map((t) => t.date)).toEqual(["2026-12-21", "2026-12-28"]);
    expect(g.later.map((t) => t.date)).toEqual(["2026-12-29"]);
    expect(g.undated).toHaveLength(1);
  });
});
