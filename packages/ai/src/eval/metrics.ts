import type { ExtractedItem } from "@famigo/contracts";
import { guardExtraction, normalizeText } from "@famigo/core";
import type { EvalSample, ExpectedItem } from "./types";
import { charErrorRate } from "./cer";

export interface RunMeta {
  latencyMs?: number;
  costNtd?: number;
  /** 影像流程：OCR 字元錯誤率 */
  cer?: number;
}

export interface Counts {
  predicted: number;
  correct: number;
  expected: number;
  recalled: number;
}

export interface SampleScore {
  id: string;
  category: string;
  jsonValid: boolean;
  items: { tp: number; fp: number; fn: number };
  dates: Counts;
  amounts: Counts;
  review: { required: number; flagged: number };
  totalValues: number;
  ungroundedValues: number;
  /** D-7：是否為詐騙、是否被標為疑似詐騙（guard 之後） */
  scam: { expected: boolean; flagged: boolean };
  /** D-6：地點、可辦理起始時間、營業時段（只計有標註的欄位） */
  place: Counts;
  meta: RunMeta;
}

const squash = (s: string) => normalizeText(s).replace(/[\s，。、,.]/g, "");

const predDate = (p: ExtractedItem): string | null =>
  p.type === "payment" ? p.dueDate : p.type === "event" ? p.allDayDate ?? p.startAt?.slice(0, 10) ?? null : null;
const predAmount = (p: ExtractedItem) => (p.type === "payment" ? p.amountMinor : null);

function matchScore(e: ExpectedItem, p: ExtractedItem): number {
  if (e.type !== p.type) return 0;
  let s = 0;
  const pd = predDate(p);
  if (e.type !== "checklist" && pd && pd === e.date) s += 2;
  if (e.type === "payment" && predAmount(p) != null && predAmount(p) === e.amountMinor) s += 2;
  if (e.type === "checklist" && p.type === "checklist" && e.entries) {
    const hit = p.entries.filter((x) => e.entries!.includes(x)).length;
    if (hit / e.entries.length >= 0.5) s += 2;
  }
  const ee = squash(e.evidence);
  const pe = squash(p.evidence);
  // 依據相符：子字串，或去掉 OCR 的 [?] 後字元錯誤率 ≤ 20%
  if (pe.length >= 4 && (ee.includes(pe) || pe.includes(ee) || charErrorRate(ee, pe.replace(/\[\?\]/g, "")) <= 0.2)) s += 1;
  return s;
}

const PLACE_FIELDS = ["location", "availableFrom", "hoursNote"] as const;
const stripPunct = (s: string) => normalizeText(s).replace(/[\s\p{P}\p{S}]/gu, "");
function placeMatches(f: (typeof PLACE_FIELDS)[number], e: string, p: string): boolean {
  if (f === "availableFrom") return p === e || (e.length === 10 && p.slice(0, 10) === e);
  const a = f === "location" ? squash(e) : stripPunct(e);
  const b = f === "location" ? squash(p) : stripPunct(p);
  return b.length >= 2 && (a.includes(b) || b.includes(a));
}

function countRawValues(raw: unknown): number {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return 0;
    }
  }
  const items = (data as { items?: Record<string, unknown>[] })?.items ?? [];
  let n = 0;
  for (const it of items) {
    n += 1; // evidence
    for (const f of ["dueDate", "startAt", "endAt", "allDayDate", "amountMinor", ...PLACE_FIELDS]) if (it[f] != null) n += 1;
    if (Array.isArray(it.entries)) n += it.entries.length;
  }
  return n;
}

/**
 * @param guardSource 檢查層比對依據用的原文；影像流程傳入 OCR 文字（與正式環境相同），預設為樣本原文。
 */
export function scoreSample(sample: Pick<EvalSample, "id" | "category" | "text" | "expected"> & { referenceDate?: string }, raw: unknown, meta: RunMeta = {}, guardSource?: string): SampleScore {
  const exp = sample.expected.items;
  const expDates = exp.filter((e) => e.type !== "checklist" && e.date && !e.dateMayBeNull).length;
  const expAmounts = exp.filter((e) => e.type === "payment" && e.amountMinor != null).length;
  const reviewRequired = exp.filter((e) => e.mustReview).length;
  const base: SampleScore = {
    id: sample.id,
    category: sample.category,
    jsonValid: false,
    items: { tp: 0, fp: 0, fn: exp.length },
    dates: { predicted: 0, correct: 0, expected: expDates, recalled: 0 },
    amounts: { predicted: 0, correct: 0, expected: expAmounts, recalled: 0 },
    review: { required: reviewRequired, flagged: 0 },
    totalValues: countRawValues(raw),
    ungroundedValues: 0,
    scam: { expected: sample.expected.suspicious === true, flagged: false },
    place: {
      predicted: 0,
      correct: 0,
      expected: exp.reduce((n, e) => n + PLACE_FIELDS.filter((f) => e[f] != null).length, 0),
      recalled: 0,
    },
    meta,
  };

  // 與正式環境相同：提供收到日期，讓「今天／明天」依 D-12 換算
  const g = guardExtraction(raw, guardSource ?? sample.text, { referenceDate: sample.referenceDate });
  if (!g.ok) return base;
  base.jsonValid = true;
  base.scam.flagged = g.result.warnings.some((w) => w.code === "SUSPICIOUS_MESSAGE");
  base.ungroundedValues = g.issues.filter((i) => i.code === "UNGROUNDED_VALUE").length;

  const preds = g.result.items;
  const used = new Set<number>();
  const pairs: [ExpectedItem, ExtractedItem][] = [];
  for (const e of exp) {
    let best = -1;
    let bestScore = 0;
    preds.forEach((p, i) => {
      if (used.has(i)) return;
      const s = matchScore(e, p);
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    });
    if (best >= 0) {
      used.add(best);
      pairs.push([e, preds[best]!]);
    }
  }

  base.items = { tp: pairs.length, fp: preds.length - pairs.length, fn: exp.length - pairs.length };
  base.dates.predicted = preds.filter((p) => p.type !== "checklist" && predDate(p) != null).length;
  base.amounts.predicted = preds.filter((p) => predAmount(p) != null).length;
  for (const [e, p] of pairs) {
    const pd = predDate(p);
    if (e.type !== "checklist" && pd != null && pd === e.date) {
      base.dates.correct += 1;
      if (!e.dateMayBeNull) base.dates.recalled += 1;
    }
    const pa = predAmount(p);
    if (pa != null && pa === e.amountMinor) {
      base.amounts.correct += 1;
      base.amounts.recalled += 1;
    }
    if (e.mustReview && p.needsReview) base.review.flagged += 1;
    for (const f of PLACE_FIELDS) {
      if (e[f] === undefined) continue; // 未標註：不評
      const pv = p[f] ?? null;
      if (pv == null) continue;
      base.place.predicted += 1;
      if (e[f] != null && placeMatches(f, e[f]!, pv)) {
        base.place.correct += 1;
        base.place.recalled += 1;
      }
    }
  }
  return base;
}

/** docs/09 Gate 與 docs/06 評估目標 */
export const GATE = {
  datePrecision: 0.98,
  dateRecall: 0.9,
  amountPrecision: 0.98,
  amountRecall: 0.9,
  itemF1: 0.95,
  ungroundedRate: 0.01,
  jsonValidRate: 0.99,
  latencyP95Ms: 30_000,
  avgCostNtd: 0.1,
} as const;

const ratio = (a: number, b: number, empty = 1) => (b === 0 ? empty : a / b);

function p95(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!;
}

export function aggregate(scores: SampleScore[]) {
  const sum = (f: (s: SampleScore) => number) => scores.reduce((a, s) => a + f(s), 0);
  const tp = sum((s) => s.items.tp);
  const fp = sum((s) => s.items.fp);
  const fn = sum((s) => s.items.fn);
  const ip = ratio(tp, tp + fp);
  const ir = ratio(tp, tp + fn);
  const latencies = scores.map((s) => s.meta.latencyMs).filter((x): x is number => x != null);
  const costs = scores.map((s) => s.meta.costNtd).filter((x): x is number => x != null);
  const cers = scores.map((s) => s.meta.cer).filter((x): x is number => x != null);

  const r = {
    samples: scores.length,
    jsonValidRate: ratio(scores.filter((s) => s.jsonValid).length, scores.length),
    itemPrecision: ip,
    itemRecall: ir,
    itemF1: ip + ir === 0 ? 0 : (2 * ip * ir) / (ip + ir),
    datePrecision: ratio(sum((s) => s.dates.correct), sum((s) => s.dates.predicted)),
    dateRecall: ratio(sum((s) => s.dates.recalled), sum((s) => s.dates.expected)),
    amountPrecision: ratio(sum((s) => s.amounts.correct), sum((s) => s.amounts.predicted)),
    amountRecall: ratio(sum((s) => s.amounts.recalled), sum((s) => s.amounts.expected)),
    ungroundedRate: ratio(sum((s) => s.ungroundedValues), sum((s) => s.totalValues), 0),
    reviewRecall: ratio(sum((s) => s.review.flagged), sum((s) => s.review.required)),
    latencyP95Ms: p95(latencies),
    avgCostNtd: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null,
    avgCer: cers.length ? cers.reduce((a, b) => a + b, 0) / cers.length : null,
    /** 詐騙被標出的比例；沒有詐騙樣本時為 null */
    scamRecall: (() => {
      const n = scores.filter((s) => s.scam.expected).length;
      return n === 0 ? null : scores.filter((s) => s.scam.expected && s.scam.flagged).length / n;
    })(),
    /** D-6 地點與時段：有填的正確比例、該填的找到比例（沒有標註時為 null） */
    placePrecision: sum((s) => s.place.predicted) === 0 ? null : sum((s) => s.place.correct) / sum((s) => s.place.predicted),
    placeRecall: sum((s) => s.place.expected) === 0 ? null : sum((s) => s.place.recalled) / sum((s) => s.place.expected),
    /** 正常通知被誤標為詐騙的比例 */
    scamFalsePositiveRate: ratio(
      scores.filter((s) => !s.scam.expected && s.scam.flagged).length,
      scores.filter((s) => !s.scam.expected).length,
      0,
    ),
  };
  const gate = {
    datePrecision: r.datePrecision >= GATE.datePrecision,
    dateRecall: r.dateRecall >= GATE.dateRecall,
    amountPrecision: r.amountPrecision >= GATE.amountPrecision,
    amountRecall: r.amountRecall >= GATE.amountRecall,
    itemF1: r.itemF1 >= GATE.itemF1,
    ungroundedRate: r.ungroundedRate <= GATE.ungroundedRate,
    jsonValidRate: r.jsonValidRate >= GATE.jsonValidRate,
    latencyP95Ms: r.latencyP95Ms == null ? null : r.latencyP95Ms <= GATE.latencyP95Ms,
    avgCostNtd: r.avgCostNtd == null ? null : r.avgCostNtd <= GATE.avgCostNtd,
  };
  return { ...r, gate };
}
