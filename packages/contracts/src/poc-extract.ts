import { z } from "zod";
import { ExtractionResultSchema, IsoDate, WarningCode } from "./extraction";

/**
 * 計畫 A（docs/poc/A-upload-poc-plan.md）：受邀家長整理自己的通知。
 * 暫時性 PoC 端點 POST /api/poc/extract，**非 API v1**（D-9），G3 實作正式 API 後移除。
 * 邀請碼放在 header（POC_INVITE_HEADER），不在 body。錯誤沿用 ApiErrorSchema。
 * 原文與照片不保存（D-10）。照片的 OCR 文字只回給上傳者本人（sourceText），用來標示依據；不寫入紀錄。
 */
import { MAX_POC_IMAGE_BYTES, MAX_POC_TEXT_CHARS, POC_CONSENT_VERSION } from "./poc-constants";
export * from "./poc-constants";

const MAX_BASE64_CHARS = Math.ceil(MAX_POC_IMAGE_BYTES / 3) * 4;

export const PocImageMediaType = z.enum(["image/jpeg", "image/png", "image/webp"]);

const common = {
  /** 收到通知的日期（Asia/Taipei），用於相對日期 */
  referenceDate: IsoDate,
  consentVersion: z.literal(POC_CONSENT_VERSION),
};

export const PocExtractRequest = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("text"),
      text: z.string().max(MAX_POC_TEXT_CHARS).refine((s) => s.trim().length > 0, "內容不可空白"),
      ...common,
    })
    .strict(),
  z
    .object({
      kind: z.literal("image"),
      imageBase64: z
        .string()
        .min(4)
        .max(MAX_BASE64_CHARS)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/, "必須是 base64"),
      mediaType: PocImageMediaType,
      ...common,
    })
    .strict(),
]);
export type PocExtractRequest = z.infer<typeof PocExtractRequest>;

export const PocExtractResponse = z
  .object({
    /** 已經過 core.guardExtraction 的結果 */
    result: ExtractionResultSchema,
    /** guard 的處理紀錄（只有代碼與欄位，不含內容） */
    issues: z.array(z.object({ code: WarningCode, field: z.string().optional() }).strict()).max(50),
    /** 照片：OCR 讀出的文字，只回給上傳者本人，用來在原文上標示依據 */
    sourceText: z.string().max(50000).optional(),
    /** 照片清晰度（文字請求沒有） */
    quality: z.enum(["ok", "low"]).optional(),
    usage: z.object({ costNtd: z.number().nonnegative() }).strict(),
    requestId: z.string().min(1),
  })
  .strict();
export type PocExtractResponse = z.infer<typeof PocExtractResponse>;
