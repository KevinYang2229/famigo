import {
  httpStatusFor,
  POC_INVITE_HEADER,
  PocExtractRequest,
  type ApiError,
  type ApiErrorCode,
  type PocExtractResponse,
} from "@famigo/contracts";
import { guardExtraction } from "@famigo/core";
import type { ProviderResult } from "../provider";

/**
 * 計畫 A 的 PoC 端點邏輯（docs/poc/A-upload-poc-plan.md）。與 Vercel 無關，方便以假的 AI 測試。
 * - 邀請碼 → 同意版本與格式 → 大小 → 圖片檔頭 → 每碼每日次數 → AI（逾時）→ guard。
 * - 原文、照片、OCR 文字、邀請碼一律不寫進紀錄（D-10）。照片的 OCR 文字只回給上傳者本人，用來標示依據。
 * - 每日次數只在同一個函式實例內計數（D-11 a）：只是防止失控迴圈，硬上限靠 Anthropic 花費上限。
 */
type ImageMediaType = "image/jpeg" | "image/png" | "image/webp";

export interface PocLogEntry {
  requestId: string;
  kind: "text" | "image" | "unknown";
  /** 文字字數或圖片位元組數（不含內容） */
  chars: number;
  latencyMs: number;
  costNtd: number;
  status: number;
  errorCode: ApiErrorCode | null;
}

export interface PocDeps {
  inviteCodes: ReadonlySet<string>;
  extractText(input: { text: string; referenceDate: string }): Promise<ProviderResult>;
  extractImage(input: { image: Buffer; mediaType: ImageMediaType; referenceDate: string }): Promise<ProviderResult & { quality?: "ok" | "low" }>;
  costNtd(usage: NonNullable<ProviderResult["usage"]>): number;
  log(entry: PocLogEntry): void;
  newRequestId(): string;
  timeoutMs: number;
  dailyLimit: number;
  /** key：`${code}:${date}` */
  counter: Map<string, number>;
  /** Asia/Taipei 今天（YYYY-MM-DD） */
  today(): string;
}

export interface PocHttpResult {
  status: number;
  body: PocExtractResponse | ApiError;
}

const MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION_FAILED: "內容格式不正確，請重新選擇通知後再試一次。",
  UNAUTHENTICATED: "請先輸入邀請碼。",
  FORBIDDEN: "邀請碼不正確或已停用。",
  NOT_FOUND: "找不到資料。",
  VERSION_CONFLICT: "資料已更新，請重新整理。",
  PAYLOAD_TOO_LARGE: "內容太大：文字請在 20,000 字以內，照片請在 3MB 以內。",
  QUOTA_EXCEEDED: "本次試用額度已用完。",
  RATE_LIMITED: "今天的試用次數已用完，明天再試試。",
  UNAVAILABLE: "目前無法整理這則通知，請稍後再試一次。",
};

const SIGNATURES: Record<ImageMediaType, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

class Timeout extends Error {}
const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Timeout()), ms))]);

export async function handlePocExtract(
  req: { headers: Record<string, string | string[] | undefined>; body: unknown },
  deps: PocDeps,
): Promise<PocHttpResult> {
  const requestId = deps.newRequestId();
  const started = Date.now();
  let kind: PocLogEntry["kind"] = "unknown";
  let chars = 0;
  let costNtd = 0;

  const finish = (status: number, body: PocHttpResult["body"], errorCode: ApiErrorCode | null): PocHttpResult => {
    deps.log({ requestId, kind, chars, latencyMs: Date.now() - started, costNtd, status, errorCode });
    return { status, body };
  };
  const fail = (code: ApiErrorCode) => finish(httpStatusFor(code), { code, message: MESSAGES[code], requestId }, code);

  // 1. 邀請碼
  const header = req.headers[POC_INVITE_HEADER];
  const invite = (Array.isArray(header) ? header[0] : header)?.trim();
  if (!invite) return fail("UNAUTHENTICATED");
  if (!deps.inviteCodes.has(invite)) return fail("FORBIDDEN");

  // 2. 格式、同意、大小
  let data = req.body;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return fail("VALIDATION_FAILED");
    }
  }
  const parsed = PocExtractRequest.safeParse(data);
  if (!parsed.success) {
    const tooBig = parsed.error.issues.some((i) => i.code === "too_big");
    return fail(tooBig ? "PAYLOAD_TOO_LARGE" : "VALIDATION_FAILED");
  }
  const input = parsed.data;
  kind = input.kind;

  // 3. 圖片檔頭須與宣告的格式相符（不只看副檔名）
  let image: Buffer | null = null;
  if (input.kind === "image") {
    image = Buffer.from(input.imageBase64, "base64");
    chars = image.length;
    if (!SIGNATURES[input.mediaType](image)) return fail("VALIDATION_FAILED");
  } else {
    chars = input.text.length;
  }

  // 4. 每碼每日次數（同一實例內）
  const key = `${invite}:${deps.today()}`;
  const used = deps.counter.get(key) ?? 0;
  if (used >= deps.dailyLimit) return fail("RATE_LIMITED");
  deps.counter.set(key, used + 1);

  // 5. AI
  let out: ProviderResult & { quality?: "ok" | "low" };
  try {
    out = await withTimeout(
      input.kind === "image"
        ? deps.extractImage({ image: image!, mediaType: input.mediaType, referenceDate: input.referenceDate })
        : deps.extractText({ text: input.text, referenceDate: input.referenceDate }),
      deps.timeoutMs,
    );
  } catch {
    return fail("UNAVAILABLE");
  }
  if (out.usage) costNtd = deps.costNtd(out.usage);
  if (out.error) return fail("UNAVAILABLE");

  // 6. 檢查層：照片以 OCR 轉錄為原文依據
  const source = input.kind === "image" ? (out.sourceText ?? "") : input.text;
  const g = guardExtraction(out.raw, source, { referenceDate: input.referenceDate });
  if (!g.ok) return fail("UNAVAILABLE");

  const body: PocExtractResponse = {
    result: g.result,
    issues: g.issues.map((i) => (i.field ? { code: i.code, field: i.field } : { code: i.code })),
    ...(input.kind === "image" ? { sourceText: source } : {}),
    ...(out.quality ? { quality: out.quality } : {}),
    usage: { costNtd },
    requestId,
  };
  return finish(200, body, null);
}
