/**
 * 計畫 B（docs/poc/B-share-poc-plan.md）：把手機「分享」進來的內容分類成既有 PoC 擷取請求能接受的形式。
 * 不依賴 zod 或原生模組，App 與測試都能直接引用。
 */
import { MAX_POC_IMAGE_BYTES, MAX_POC_TEXT_CHARS } from "./poc-constants";

/** 分享套件給的內容（只列用得到的欄位）。 */
export interface SharedInput {
  text?: string | null;
  webUrl?: string | null;
  files?: { path: string; mimeType: string; size?: number | null; fileName?: string | null }[] | null;
}

export type ShareClass =
  | { kind: "text"; text: string; truncated?: true }
  | { kind: "image"; path: string; mimeType: string; mustConvert: boolean; mustShrink: boolean }
  | { kind: "unsupported"; reason: "empty" | "file_type" };

/** 伺服器直接接受的照片格式；其他照片格式（如 HEIC）要先轉成 JPEG。 */
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp"]);

export function classifyShare(input: SharedInput): ShareClass {
  const files = input.files ?? [];
  // 照片通知的內容在照片裡，有照片就優先用照片（一次只處理一張）
  const photo = files.find((f) => f.mimeType.startsWith("image/"));
  if (photo) {
    return {
      kind: "image",
      path: photo.path,
      mimeType: photo.mimeType,
      mustConvert: !ACCEPTED.has(photo.mimeType),
      mustShrink: (photo.size ?? 0) > MAX_POC_IMAGE_BYTES,
    };
  }
  if (files.length > 0) return { kind: "unsupported", reason: "file_type" };

  const text = (input.text ?? "").trim() || (input.webUrl ?? "").trim();
  if (!text) return { kind: "unsupported", reason: "empty" };
  if (text.length > MAX_POC_TEXT_CHARS) return { kind: "text", text: text.slice(0, MAX_POC_TEXT_CHARS), truncated: true };
  return { kind: "text", text };
}

/** 驗收紀錄用：只記分享進來的「類型」，不含文字、路徑、檔名（避免記到兒童資料）。 */
export function shareTypeLog(input: SharedInput, sourceApp?: string | null) {
  const files = input.files ?? [];
  return {
    hasText: Boolean(input.text && input.text.trim()),
    hasUrl: Boolean(input.webUrl),
    mimeTypes: files.map((f) => f.mimeType),
    fileCount: files.length,
    sourceApp: sourceApp ?? null,
  };
}

/**
 * 分享內容 → 既有 PoC 擷取請求的主體（不含 referenceDate／consentVersion，由 extractMyNotice 補上）。
 * 照片一定要先在手機上重新編碼成 JPEG（去 EXIF、HEIC 轉檔、縮小），只送 base64，不送本機路徑。
 */
export function toPocInput(
  share: Exclude<ShareClass, { kind: "unsupported" }>,
  jpegBase64?: string,
): { kind: "text"; text: string } | { kind: "image"; imageBase64: string; mediaType: "image/jpeg" } {
  if (share.kind === "text") return { kind: "text", text: share.text };
  if (!jpegBase64) throw new Error("PHOTO_NOT_PREPARED");
  return { kind: "image", imageBase64: jpegBase64, mediaType: "image/jpeg" };
}
