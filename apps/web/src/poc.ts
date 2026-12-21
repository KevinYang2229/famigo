import type { ExtractionResult } from "@famigo/contracts";
import { MAX_POC_IMAGE_BYTES, POC_CONSENT_VERSION, POC_INVITE_HEADER } from "@famigo/contracts/poc-constants";

/** 計畫 A：受邀家長整理自己的通知（docs/poc/A-upload-poc-plan.md）。 */
export interface PocResult {
  result: ExtractionResult;
  issues: { code: string; field?: string }[];
  sourceText?: string;
  quality?: "ok" | "low";
  usage: { costNtd: number };
  requestId: string;
}

export type MyInput = { kind: "text"; text: string } | { kind: "image"; imageBase64: string; mediaType: "image/jpeg" };

const FALLBACK = "目前無法整理這則通知，請稍後再試一次。";

export async function extractMyNotice(
  req: { invite: string; input: MyInput; referenceDate: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; data: PocResult } | { ok: false; message: string; invalidInvite?: boolean }> {
  let res: Response;
  try {
    res = await fetchImpl("/api/poc/extract", {
      method: "POST",
      headers: { "content-type": "application/json", [POC_INVITE_HEADER]: req.invite.trim() },
      body: JSON.stringify({ ...req.input, referenceDate: req.referenceDate, consentVersion: POC_CONSENT_VERSION }),
    });
  } catch {
    return { ok: false, message: "連不上伺服器，請確認網路後再試一次。" };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok && body && typeof body.result === "object" && body.result && Array.isArray((body.result as ExtractionResult).items)) {
    return { ok: true, data: body as unknown as PocResult };
  }
  const message = body && typeof body.message === "string" && typeof body.code === "string" ? body.message : FALLBACK;
  if (res.status === 403) return { ok: false, message, invalidInvite: true };
  return { ok: false, message };
}

/** 長邊縮到 max 以內，維持比例，不放大。 */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** 收到通知的日期以台灣時間為準。 */
export function taipeiToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * 在手機上縮小照片並重新編碼成 JPEG：會去掉 EXIF（含 GPS），也把 HEIC 等格式轉成 JPEG。
 * 長邊先縮到 2000px；仍超過上限就再縮小。
 */
export async function preparePhoto(file: File): Promise<{ imageBase64: string; mediaType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  for (const max of [2000, 1600, 1200]) {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (blob && blob.size <= MAX_POC_IMAGE_BYTES) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      bitmap.close();
      return { imageBase64: btoa(bin), mediaType: "image/jpeg" };
    }
  }
  bitmap.close();
  throw new Error("PHOTO_TOO_LARGE");
}

export const CONSENT_POINTS = [
  "只用來把這則通知整理成待辦，供這次試用。",
  "內容會傳送給 Anthropic（Claude）處理。",
  "Famigo 不保存你的原文或照片，處理完就丟棄；紀錄只有時間、大小和費用，不含內容。Anthropic 依其條款可能暫存一段時間。",
  "你有權提供這份通知。建議遮住孩子的姓名、身分證號等，不遮也能使用。",
  "這是測試版，結果可能有誤，請對照原文確認。",
] as const;
