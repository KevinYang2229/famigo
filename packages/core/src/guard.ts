import {
  ExtractionResultSchema,
  type ExtractedItem,
  type ExtractionResult,
  type WarningCode,
} from "@famigo/contracts";
import { findAmounts } from "./amounts";
import { findDateMentions, findRelativeDates, normalizeText } from "./dates";

/**
 * AI 輸出防線（docs/06 步驟 4、docs/03 日期規則）。
 * - schema 驗證（含禁止多餘欄位）
 * - 原文依據必須出現在輸入原文中，否則丟棄該項
 * - 日期、金額、清單項目必須能在依據中找到；找不到者改為 null 並要求確認（禁止猜測）
 * - 缺年、相對日期、星期不一致 → needsReview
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

export function guardExtraction(raw: unknown, sourceText: string): GuardOutcome {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, error: "INVALID_JSON", detail: String(e) };
    }
  }
  const parsed = ExtractionResultSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "SCHEMA_MISMATCH", detail: parsed.error.message };

  const src = squash(sourceText);
  const issues: GuardIssue[] = [];
  const warnings: Warn[] = [...parsed.data.warnings];
  const items: ExtractedItem[] = [];

  const warn = (code: WarningCode, message: string, evidence?: string) => {
    if (!warnings.some((w) => w.code === code && w.evidence === evidence)) {
      warnings.push(evidence ? { code, message, evidence } : { code, message });
    }
  };

  parsed.data.items.forEach((orig, idx) => {
    const item = structuredClone(orig) as ExtractedItem & Record<string, unknown>;
    const ev = squash(item.evidence);
    if (!src.includes(ev)) {
      issues.push({ itemIndex: idx, code: "UNGROUNDED_VALUE", field: "evidence", message: "原文依據不在輸入中，已移除此項" });
      return;
    }
    if (looksLikeInstruction(item.evidence)) {
      issues.push({ itemIndex: idx, code: "INSTRUCTION_IGNORED", field: "evidence", message: "依據為文件內的指令文字，已移除此項" });
      warn("INSTRUCTION_IGNORED", "文件含疑似指令文字，已忽略", item.evidence);
      return;
    }

    const ungrounded =(field: string, message: string) => {
      (item as Record<string, unknown>)[field] = null;
      if (!item.missingFields.includes(field)) item.missingFields.push(field);
      item.needsReview = true;
      issues.push({ itemIndex: idx, code: "UNGROUNDED_VALUE", field, message });
      warn("UNGROUNDED_VALUE", `${item.title}：${message}`, item.evidence);
    };

    // 日期欄位
    const dateFields =
      item.type === "event" ? (["allDayDate", "startAt", "endAt"] as const) : (["dueDate"] as const);
    const parseable = compactForParsing(item.evidence);
    const mentions = findDateMentions(parseable);
    const relatives = findRelativeDates(parseable);
    for (const f of dateFields) {
      const v = item[f as keyof typeof item] as string | null;
      if (v == null) continue;
      const [y, mo, d] = v.slice(0, 10).split("-").map(Number) as [number, number, number];
      const hit = mentions.find((m) => m.month === mo && m.day === d);
      if (hit) {
        if (hit.year !== null && hit.year !== y) {
          ungrounded(f, `${f} 年份與原文不符`);
          continue;
        }
        if (hit.year === null) {
          item.needsReview = true;
          warn("MISSING_YEAR", "原文未寫年份，請確認年份", hit.raw);
          if (hit.weekday !== null && new Date(Date.UTC(y, mo - 1, d)).getUTCDay() !== hit.weekday) {
            warn("WEEKDAY_MISMATCH", "推定年份與原文星期不一致，請確認日期", hit.raw);
          }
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
        issues.push({ itemIndex: idx, code: "UNGROUNDED_VALUE", field: "entries", message: "部分準備項目不在原文中，已移除" });
      }
      if (kept.length === 0) {
        issues.push({ itemIndex: idx, code: "UNGROUNDED_VALUE", field: "entries", message: "清單沒有可依據的項目，已移除此項" });
        return;
      }
      item.entries = kept;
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
