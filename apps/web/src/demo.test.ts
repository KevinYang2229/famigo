import { describe, expect, it } from "vitest";
import data from "./demo-data.json";
import { draftsFrom, evidenceRanges, formatAvailableFrom, groupTasks, hintsFor, mapUrl, splitWearItems, toTask, type Task } from "./demo";
import type { ExtractionResult } from "@famigo/contracts";

const notice = (id: string) => data.notices.find((n) => n.id === id)!;
const result = (id: string) => notice(id).result as ExtractionResult;

describe("hintsFor", () => {
  it("quotes the actual relative word (今天, not a fixed 明天)", () => {
    const item = { type: "event", title: "接小孩", startAt: "2026-12-22T16:30:00+08:00", endAt: null, allDayDate: null, evidence: "今天下午4:30要接小孩下課", needsReview: true, missingFields: [] } as never;
    const texts = hintsFor(item, [{ code: "RELATIVE_DATE", message: "x", evidence: "今天" }]).map((h) => h.text);
    expect(texts).toContain("原文寫「今天」，已依收到通知的日期換算，請確認日期");
  });
  it("asks to confirm the year when the source had none", () => {
    const r = result("syn-missing_year-01");
    const hints = hintsFor(r.items[0]!, r.warnings);
    expect(hints.some((h) => h.tone === "review" && h.text.startsWith("原文沒寫年份"))).toBe(true);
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

describe("hintsFor missing year", () => {
  const w = [{ code: "MISSING_YEAR" as const, message: "x", evidence: "1月6日" }];
  const base = { type: "payment" as const, title: "午餐費", evidence: "午餐費600元請於1月6日前繳交", needsReview: true, missingFields: [], amountMinor: 60000, currency: "TWD" as const };
  it("says the date was left blank when the model did not propose one", () => {
    const t = hintsFor({ ...base, dueDate: null }, w).map((h) => h.text);
    expect(t).toContain("原文沒寫年份，請自己填上日期");
    expect(t.join()).not.toMatch(/先填了/);
  });
  it("says a nearest date was proposed when the model filled one", () => {
    expect(hintsFor({ ...base, dueDate: "2027-01-06" }, w).map((h) => h.text)).toContain("原文沒寫年份，先填了最近的日期，請確認年份");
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
    const mk = (date: string | null): Task => ({ id: date ?? "x", title: "t", type: "payment", date, time: null, amountMinor: null, entries: [], waitingNewDate: false, location: null, availableFrom: null, hoursNote: null, done: false });
    const g = groupTasks([mk("2026-12-20"), mk("2026-12-21"), mk("2026-12-28"), mk("2026-12-29"), mk(null)], today);
    expect(g.overdue.map((t) => t.date)).toEqual(["2026-12-20"]);
    expect(g.soon.map((t) => t.date)).toEqual(["2026-12-21", "2026-12-28"]);
    expect(g.later.map((t) => t.date)).toEqual(["2026-12-29"]);
    expect(g.undated).toHaveLength(1);
  });
});

describe("D-8 等待新日期", () => {
  const r = result("hh-postponed-01");
  it("marks the postponed notice as waiting for a new date, with no date", () => {
    const [d] = draftsFrom(r);
    expect(d!.waitingNewDate).toBe(true);
    expect(d!.date).toBeNull();
    expect(d!.hints.map((h) => h.text)).toContain("已經延期，新日期還沒公布；收到新通知再填上");
    expect(d!.hints.some((h) => h.text.startsWith("原文沒有明確日期"))).toBe(false);
  });
  it("puts it in its own group, unless the parent filled in a date", () => {
    const [d] = draftsFrom(r);
    const waiting = toTask(d!);
    const filled = toTask({ ...d!, date: "2027-01-30" });
    const g = groupTasks([waiting, filled], "2026-12-21");
    expect(g.waiting.map((t) => t.id)).toEqual([waiting.id]);
    expect(g.undated).toHaveLength(0);
    expect(g.later.map((t) => t.id)).toEqual([filled.id]);
  });
});

describe("D-6 地點與可辦理時段", () => {
  const r: ExtractionResult = {
    schemaVersion: "1",
    warnings: [],
    items: [
      {
        type: "checklist", title: "領取掛號郵件", dueDate: "2027-01-05", entries: ["身分證"],
        evidence: "請於2027年1月5日前攜帶身分證領取", needsReview: false, missingFields: [],
        location: "示範郵局", availableFrom: "2026-12-22T12:00:00+08:00", hoursNote: "週六8:30-12:00",
      },
    ],
  };
  it("carries location, availableFrom and hours from the AI result to the task", () => {
    const [d] = draftsFrom(r);
    expect(d).toMatchObject({ location: "示範郵局", availableFrom: "2026-12-22T12:00:00+08:00", hoursNote: "週六8:30-12:00" });
    const t = toTask({ ...d!, location: "  改過的郵局 " });
    expect(t).toMatchObject({ location: "改過的郵局", availableFrom: "2026-12-22T12:00:00+08:00", hoursNote: "週六8:30-12:00" });
    expect(toTask({ ...d!, location: "   " }).location).toBeNull();
  });
  it("treats missing fields from older results as blank", () => {
    const old = structuredClone(r);
    const { location, availableFrom, hoursNote, ...v1 } = old.items[0]!;
    old.items[0] = v1 as typeof old.items[0];
    const [d] = draftsFrom(old);
    expect(d).toMatchObject({ location: null, availableFrom: null, hoursNote: null });
  });
  it("formats availableFrom for parents", () => {
    expect(formatAvailableFrom("2026-12-22T12:00:00+08:00", "2026-12-21")).toBe("12/22（二）12:00 起");
    expect(formatAvailableFrom("2027-01-04", "2026-12-21")).toBe("2027/1/4（一）起");
  });
  it("hides hours for an event that already has a time (an outage is not business hours)", () => {
    const ev: ExtractionResult = {
      schemaVersion: "1",
      warnings: [],
      items: [{
        type: "event", title: "停水", startAt: "2027-01-14T09:00:00+08:00", endAt: "2027-01-14T16:00:00+08:00", allDayDate: null,
        evidence: "116年1月14日上午9時至下午4時停水", needsReview: false, missingFields: [], hoursNote: "上午9時至下午4時",
      }],
    };
    expect(draftsFrom(ev)[0]!.hoursNote).toBeNull();
  });
});

describe("mapUrl", () => {
  it("builds a Google Maps search link with the place encoded", () => {
    expect(mapUrl(" 示範郵局 ")).toBe("https://www.google.com/maps/search/?api=1&query=%E7%A4%BA%E7%AF%84%E9%83%B5%E5%B1%80");
    expect(mapUrl("範例路100號&2樓")).toContain("query=%E7%AF%84%E4%BE%8B%E8%B7%AF100%E8%99%9F%262%E6%A8%93");
  });
});

describe("splitWearItems", () => {
  it("turns the bracketed things to wear into tags", () => {
    expect(splitWearItems("接小孩下課（穿背心、戴安全帽）")).toEqual({ base: "接小孩下課", items: ["穿背心", "戴安全帽"] });
    expect(splitWearItems("運動會(穿運動服和戴帽子)")).toEqual({ base: "運動會", items: ["穿運動服", "戴帽子"] });
    expect(splitWearItems("單車體驗（參加者戴安全帽）")).toEqual({ base: "單車體驗", items: ["戴安全帽"] });
  });
  it("leaves titles without a trailing bracket alone", () => {
    expect(splitWearItems("小兒科門診")).toEqual({ base: "小兒科門診", items: [] });
    expect(splitWearItems("（重要）家長會")).toEqual({ base: "（重要）家長會", items: [] });
    expect(splitWearItems("家長會（第二次）")).toEqual({ base: "家長會（第二次）", items: [] });
  });
});
