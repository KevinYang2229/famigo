import {
  ExtractedItem as ExtractedItemSchema,
  ExtractionResultSchema,
  type ExtractedItem,
  type ExtractionResult,
  type WarningCode,
} from "@famigo/contracts";
import { findAmounts } from "./amounts";
import { findDateMentions, findRelativeDates, normalizeText } from "./dates";
import { looksSuspicious, scamReasons } from "./scam";
import { waitingForNewDate } from "./postponed";
import { findClockTime, resolveRelativeDay } from "./relative-day";

/**
 * AI 輸出防線（docs/06 步驟 4、docs/03 日期規則）。
 * - schema 驗證（含禁止多餘欄位）
 * - 原文依據必須出現在輸入原文中，否則丟棄該項
 * - 日期、金額、清單項目必須能在依據中找到；找不到者改為 null 並要求確認（禁止猜測）
 * - 缺年 → 日期留空並需確認（D-1）；相對日期、星期不一致 → needsReview
 * guard 不寫入資料庫；確認仍由成人執行。
 */
export interface GuardIssue {
  itemIndex: number;
  code: WarningCode;
  field?: string;
  message: string;
}

export type GuardOutcome =
  | { ok: true; result: ExtractionResult; issues: GuardIssue[] }
  | { ok: false; error: "INVALID_JSON" | "SCHEMA_MISMATCH"; detail: string };

const squash = (s: string) => normalizeText(s).replace(/\s+/g, "");
/** 去掉標點與空白，只比對文字與數字（判斷模型是否只改了斷行或標點） */
const stripPunct = (s: string) => squash(s).replace(/[，。、；：,.;:！？!?「」『』（）()【】\[\]～~\-—]/g, "");

/** OCR 常見斷行與數字間空格（「2027\n/1/18」「1 2 0 0元」）：辨識日期金額前先接回，其餘空白保留。 */
export const compactForParsing = (s: string) =>
  normalizeText(s)
    .replace(/[ \t]*\n[ \t]*/g, "")
    .replace(/(\d)[ \t]+(?=[\d,./])/g, "$1")
    .replace(/([,./])[ \t]+(?=\d)/g, "$1");

/** 指令型文字特徵（啟發式，非完整防護；主要防線仍是 AI 無寫入/付款/通知權限＋成人確認）。 */
const INSTRUCTION_RE =
  /忽略(?:之前|先前|以上|前面)?.{0,4}(?:指示|指令|規則)|ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|系統訊息|system\s*prompt|\[\s*(?:admin|system)\s*\]|\bAI\s*請|請(?:助理|AI|模型)|直接完成付款|自動通知/i;

export const looksLikeInstruction = (s: string) => INSTRUCTION_RE.test(normalizeText(s));



type Warn = ExtractionResult["warnings"][number];

/** 日期可能變動的說法：模型不一定會標確認（r001 同一張照片兩次結果不同），由規則補強。 */
const MAY_CHANGE_RE = /順延|延期|改期|另行通知|另訂|暫定|待定|視天候|如遇(?:雨|颱風|假日|天候)/;

/** 取原文中包含 needle 的那一句（以句號、問號、驚嘆號分句；原文已去除空白）。 */
function sentenceAround(src: string, needle: string): string {
  const i = src.indexOf(needle);
  if (i < 0 || !needle) return "";
  const before = src.slice(0, i);
  const start = Math.max(before.lastIndexOf("。"), before.lastIndexOf("！"), before.lastIndexOf("？")) + 1;
  const rest = src.slice(i + needle.length).search(/[。！？]/);
  return src.slice(start, rest < 0 ? src.length : i + needle.length + rest + 1);
}

export interface GuardOptions {
  /** 收到通知的日期（Asia/Taipei，YYYY-MM-DD）；有提供時，「今天／明天／後天」會換算成日期（D-12） */
  referenceDate?: string;
}

export function guardExtraction(raw: unknown, sourceText: string, opts: GuardOptions = {}): GuardOutcome {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, error: "INVALID_JSON", detail: String(e) };
    }
  }
  // 個別事項格式錯（例如清單是空的）只丟掉那一則；外層格式錯仍整份拒絕
  const issues: GuardIssue[] = [];
  let keptIdx: number[] | null = null;
  const rawItems = (data as { items?: unknown })?.items;
  if (Array.isArray(rawItems) && !ExtractionResultSchema.safeParse(data).success) {
    keptIdx = [];
    rawItems.forEach((it, i) => {
      if (ExtractedItemSchema.safeParse(it).success) keptIdx!.push(i);
      else issues.push({ itemIndex: i, code: "UNGROUNDED_VALUE", field: "schema", message: "事項格式不符，已移除此項" });
    });
    data = { ...(data as object), items: keptIdx.map((i) => rawItems[i]) };
  }
  const parsed = ExtractionResultSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "SCHEMA_MISMATCH", detail: parsed.error.message };
  const origIdx = (i: number) => (keptIdx ? keptIdx[i]! : i);

  const src = squash(sourceText);
  const warnings: Warn[] = [...parsed.data.warnings];
  const items: ExtractedItem[] = [];

  const warn = (code: WarningCode, message: string, evidence?: string) => {
    if (!warnings.some((w) => w.code === code && w.evidence === evidence)) {
      warnings.push(evidence ? { code, message, evidence } : { code, message });
    }
  };

  // 疑似詐騙：規則或模型任一方判定即成立；不產生任何事項（詐騙要你做的事不能變成待辦），只留警告
  const modelScam = parsed.data.warnings.find((w) => w.code === "SUSPICIOUS_MESSAGE");
  const ruleScam = looksSuspicious(sourceText);
  const suspicious = Boolean(modelScam || ruleScam);
  if (ruleScam && !modelScam) {
    const why = scamReasons(sourceText).map((r) => r.label).join("、");
    warn("SUSPICIOUS_MESSAGE", `疑似詐騙：${why}`.slice(0, 200), ruleScam);
  }

  parsed.data.items.forEach((orig, idx) => {
    const item = structuredClone(orig) as ExtractedItem & Record<string, unknown>;
    const ev = squash(item.evidence);
    if (!src.includes(ev)) {
      // 模型有時把多行原文調換順序、以「；」等符號接起來：每一段都逐字出現在原文才保留，並要求確認
      // 或只把換行改成標點（「768元\n繳費期限」→「768元，繳費期限」）：去掉標點後逐字相符也保留
      const fragments = ev.split(/[；;｜|]|\.\.\.|…/).filter((f) => f.length > 0);
      const reordered = fragments.length >= 2 && fragments.every((f) => src.includes(f));
      const repunctuated = stripPunct(ev).length >= 4 && stripPunct(src).includes(stripPunct(ev));
      if (!reordered && !repunctuated) {
        issues.push({ itemIndex: origIdx(idx), code: "UNGROUNDED_VALUE", field: "evidence", message: "原文依據不在輸入中，已移除此項" });
        return;
      }
      item.needsReview = true;
    }
    if (looksLikeInstruction(item.evidence)) {
      issues.push({ itemIndex: origIdx(idx), code: "INSTRUCTION_IGNORED", field: "evidence", message: "依據為文件內的指令文字，已移除此項" });
      warn("INSTRUCTION_IGNORED", "文件含疑似指令文字，已忽略", item.evidence);
      return;
    }

    if (suspicious) {
      issues.push({ itemIndex: origIdx(idx), code: "SUSPICIOUS_MESSAGE", message: "疑似詐騙訊息，不建立事項" });
      return;
    }

    const ungrounded =(field: string, message: string) => {
      (item as Record<string, unknown>)[field] = null;
      if (!item.missingFields.includes(field)) item.missingFields.push(field);
      item.needsReview = true;
      issues.push({ itemIndex: origIdx(idx), code: "UNGROUNDED_VALUE", field, message });
      warn("UNGROUNDED_VALUE", `${item.title}：${message}`, item.evidence);
    };

    // 日期欄位
    const dateFields =
      item.type === "event" ? (["allDayDate", "startAt", "endAt"] as const) : (["dueDate"] as const);
    // D-8：已延期、新日期未定 → 原日期作廢，全部留空，保留事項並標「等待新日期」
    const waiting = waitingForNewDate(item.evidence);
    if (waiting) {
      for (const f of dateFields) (item as Record<string, unknown>)[f] = null;
      const main = item.type === "event" ? "startAt" : "dueDate";
      if (!item.missingFields.includes(main)) item.missingFields.push(main);
      if (item.type === "event" && !item.missingFields.includes("allDayDate")) item.missingFields.push("allDayDate");
      item.needsReview = true;
      warn("AMBIGUOUS_DATE", `原文提到「${waiting}」：已延期，等待新日期`, waiting);
    }
    const parseable = compactForParsing(item.evidence);
    const mentions = findDateMentions(parseable);
    const relatives = findRelativeDates(parseable);
    const dateHits: string[] = [];
    // D-12：依據沒有寫出日期、只寫「今天／明天／後天」→ 依收到日期換算（由程式算，不採用模型猜的日期），時間取自原文
    const relDay =
      opts.referenceDate && !waiting && mentions.length === 0 ? resolveRelativeDay(item.evidence, opts.referenceDate) : null;
    if (relDay) {
      const rec = item as Record<string, unknown>;
      for (const f of dateFields) rec[f] = null;
      const filled = item.type === "event" ? ["startAt", "allDayDate"] : ["dueDate"];
      if (item.type === "event") {
        const t = findClockTime(item.evidence);
        if (t) rec.startAt = `${relDay.iso}T${t.hhmm}:00+08:00`;
        else rec.allDayDate = relDay.iso;
      } else {
        rec.dueDate = relDay.iso;
      }
      item.missingFields = item.missingFields.filter((f) => !filled.includes(f));
      item.needsReview = true;
      warn("RELATIVE_DATE", `原文寫「${relDay.raw}」，依收到日期換算為 ${relDay.iso}，請確認`, relDay.raw);
    }
    // D-1：依據裡只有沒寫年份的日期、模型也留空時，仍要標缺年並要求確認（模型可能忘了標）
    if (!waiting && dateFields.every((f) => item[f as keyof typeof item] == null)) {
      const yearless = mentions.find((m) => m.year === null);
      if (yearless && !mentions.some((m) => m.year !== null)) {
        item.needsReview = true;
        warn("MISSING_YEAR", "原文未寫年份，日期留空，請家長填寫", yearless.raw);
      }
    }
    for (const f of relDay ? [] : dateFields) {
      const v = item[f as keyof typeof item] as string | null;
      if (v == null) continue;
      const [y, mo, d] = v.slice(0, 10).split("-").map(Number) as [number, number, number];
      const hit = mentions.find((m) => m.month === mo && m.day === d);
      if (hit) dateHits.push(hit.raw);
      if (hit) {
        if (hit.year !== null && hit.year !== y) {
          ungrounded(f, `${f} 年份與原文不符`);
          continue;
        }
        if (hit.year === null) {
          // D-1（2026-12-21 決定）：原文沒寫年份 → 一律留空由家長填，不採用模型推定的年份
          (item as Record<string, unknown>)[f] = null;
          if (!item.missingFields.includes(f)) item.missingFields.push(f);
          item.needsReview = true;
          warn("MISSING_YEAR", "原文未寫年份，日期留空，請家長填寫", hit.raw);
          continue;
        }
        if (hit.roc) warn("ROC_YEAR_CONVERTED", `民國年已轉換為西元 ${hit.iso}`, hit.raw);
        if (hit.weekdayMismatch) {
          item.needsReview = true;
          warn("WEEKDAY_MISMATCH", "日期與星期不一致，請確認", hit.raw);
        }
      } else if (relatives.length > 0) {
        item.needsReview = true;
        warn("RELATIVE_DATE", "原文為相對日期，請確認實際日期", relatives[0]!.raw);
      } else {
        ungrounded(f, `${f} 在原文依據中找不到`);
      }
    }

    // 日期可能變動（順延、延期、暫定…）：看依據本身，以及原文中該日期所在的那一句
    const hasDate = dateFields.some((f) => item[f as keyof typeof item] != null);
    if (hasDate) {
      const sentences = [normalizeText(item.evidence), ...dateHits.map((h) => sentenceAround(src, squash(h)))];
      const m = sentences.map((t) => MAY_CHANGE_RE.exec(t)).find(Boolean);
      if (m) {
        item.needsReview = true;
        warn("AMBIGUOUS_DATE", `原文提到「${m[0]}」，日期可能變動，請確認`, m[0]);
      }
    }

    // 金額
    if (item.type === "payment" && item.amountMinor != null) {
      const amounts = findAmounts(parseable).map((a) => a.minor);
      if (!amounts.includes(item.amountMinor)) ungrounded("amountMinor", "金額在原文依據中找不到");
      else if (item.currency == null) item.currency = "TWD";
    }

    // 清單項目：須出現在原文中；只在依據外找到的保留但需確認（模型常只引用日期那一行，不可因此整件事消失）
    if (item.type === "checklist") {
      const kept = item.entries.filter((e) => src.includes(squash(e)));
      if (kept.some((e) => !ev.includes(squash(e)))) item.needsReview = true;
      if (kept.length !== item.entries.length) {
        item.needsReview = true;
        issues.push({ itemIndex: origIdx(idx), code: "UNGROUNDED_VALUE", field: "entries", message: "部分準備項目不在原文中，已移除" });
      }
      if (kept.length === 0) {
        issues.push({ itemIndex: origIdx(idx), code: "UNGROUNDED_VALUE", field: "entries", message: "清單沒有可依據的項目，已移除此項" });
        return;
      }
      item.entries = kept;
    }

    // D-6 地點與營業時段：須出現在原文（可在依據之外）；只差標點的保留但需確認
    for (const f of ["location", "hoursNote"] as const) {
      const v = item[f];
      if (v == null) continue;
      if (src.includes(squash(v))) continue;
      if (stripPunct(v).length >= 2 && stripPunct(src).includes(stripPunct(v))) {
        item.needsReview = true;
        continue;
      }
      ungrounded(f, f === "location" ? "地點在原文中找不到" : "營業時段在原文中找不到");
    }

    // D-6 可辦理起始時間：日期須在原文中（含年份，D-1）；時間在同一句找不到就只留日期
    if (item.availableFrom != null) {
      const v = item.availableFrom;
      const [y, mo, d] = v.slice(0, 10).split("-").map(Number) as [number, number, number];
      const hit = findDateMentions(compactForParsing(sourceText)).find((m) => m.month === mo && m.day === d);
      if (!hit || (hit.year !== null && hit.year !== y)) {
        ungrounded("availableFrom", "可辦理起始日期在原文中找不到");
      } else if (hit.year === null) {
        item.availableFrom = null;
        item.needsReview = true;
        warn("MISSING_YEAR", "原文未寫年份，可辦理起始日期留空，請家長填寫", hit.raw);
      } else if (v.length > 10) {
        const h = Number(v.slice(11, 13));
        const mm = v.slice(14, 16);
        const hours = [String(h), String(h).padStart(2, "0"), ...(h > 12 ? [String(h - 12)] : [])];
        const timeRe = new RegExp(`(?<!\\d)(?:${hours.join("|")})(?:時|點|:${mm})`);
        if (!timeRe.test(sentenceAround(src, squash(hit.raw)))) {
          item.availableFrom = v.slice(0, 10);
          item.needsReview = true;
        }
      }
    }

    // 必要欄位缺漏
    const required: string[] =
      item.type === "payment" ? ["dueDate", "amountMinor"] : item.type === "event" ? [] : [];
    if (item.type === "event" && item.startAt == null && item.allDayDate == null) required.push("startAt");
    for (const f of required) {
      if ((item as Record<string, unknown>)[f] == null && !item.missingFields.includes(f)) item.missingFields.push(f);
    }
    if (item.missingFields.length > 0) item.needsReview = true;

    items.push(item);
  });

  const result = ExtractionResultSchema.parse({
    schemaVersion: parsed.data.schemaVersion,
    items,
    warnings: warnings.slice(0, 20),
  });
  return { ok: true, result, issues };
}
