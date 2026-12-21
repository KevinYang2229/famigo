import { z } from "zod";

/**
 * docs/06 結構化輸出。AI 只產生候選事項；確認前不得寫入正式事項。
 * D-6（2026-12-21 核准）：新增選填欄位 location／availableFrom／hoursNote，向後相容，schemaVersion 維持 "1"。
 */
export const EXTRACTION_SCHEMA_VERSION = "1" as const;

const isRealDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};

/** 全天日期：YYYY-MM-DD，且為真實存在的日期。 */
export const IsoDate = z.string().refine(isRealDate, "必須是有效的 YYYY-MM-DD 日期");
/** 含明確時區偏移的時間；不接受隱含時區。 */
export const IsoDateTime = z.string().datetime({ offset: true });

export const WarningCode = z.enum([
  "MISSING_YEAR",
  "ROC_YEAR_CONVERTED",
  "RELATIVE_DATE",
  "WEEKDAY_MISMATCH",
  "AMBIGUOUS_DATE",
  "UNGROUNDED_VALUE",
  "INSTRUCTION_IGNORED",
  "LOW_QUALITY_INPUT",
  "NO_ACTIONABLE_ITEMS",
  /** D-7：疑似詐騙（要求點連結輸入密碼、透過連結付款等）；不產生繳費事項，提示家長用官方管道查證 */
  "SUSPICIOUS_MESSAGE",
]);
export type WarningCode = z.infer<typeof WarningCode>;

export const ExtractionWarning = z
  .object({
    code: WarningCode,
    message: z.string().min(1).max(200),
    evidence: z.string().max(500).optional(),
  })
  .strict();

const base = {
  title: z.string().min(1).max(80),
  /** 原文依據：必須能在輸入原文中找到（由 core.guard 檢查）。 */
  evidence: z.string().min(1).max(500),
  needsReview: z.boolean(),
  missingFields: z.array(z.string()).max(10),
  /** D-6（選填）：要去哪裡辦、活動在哪裡；須逐字出現在原文。 */
  location: z.string().min(1).max(80).nullable().optional(),
  /** D-6（選填）：從何時起可以辦理（例如郵件幾點起可領）；全天日期或含時區時間。 */
  availableFrom: z.union([IsoDate, IsoDateTime]).nullable().optional(),
  /** D-6（選填）：營業或可辦理時段，照原文抄錄（例如「週六8:30-12:00」）；須出現在原文。 */
  hoursNote: z.string().min(1).max(80).nullable().optional(),
};

export const PaymentItem = z
  .object({
    type: z.literal("payment"),
    ...base,
    dueDate: IsoDate.nullable(),
    /** 新台幣元的百分之一；NT$350 = 35000。 */
    amountMinor: z.number().int().nonnegative().nullable(),
    currency: z.literal("TWD").nullable(),
  })
  .strict();

export const EventItem = z
  .object({
    type: z.literal("event"),
    ...base,
    startAt: IsoDateTime.nullable(),
    endAt: IsoDateTime.nullable(),
    allDayDate: IsoDate.nullable(),
  })
  .strict();

export const ChecklistItem = z
  .object({
    type: z.literal("checklist"),
    ...base,
    dueDate: IsoDate.nullable(),
    entries: z.array(z.string().min(1).max(60)).min(1).max(30),
  })
  .strict();

export const ExtractedItem = z.discriminatedUnion("type", [PaymentItem, EventItem, ChecklistItem]);
export type ExtractedItem = z.infer<typeof ExtractedItem>;

export const ExtractionResultSchema = z
  .object({
    schemaVersion: z.literal(EXTRACTION_SCHEMA_VERSION),
    items: z.array(ExtractedItem).max(20),
    warnings: z.array(ExtractionWarning).max(20),
  })
  .strict();
export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;
