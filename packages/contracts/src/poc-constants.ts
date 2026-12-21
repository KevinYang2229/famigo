/** 計畫 A 的常數；不依賴 zod，網頁可直接引用。 */
export const POC_INVITE_HEADER = "x-famigo-invite";
/** 同意說明改版時遞增；伺服器只接受目前版本 */
export const POC_CONSENT_VERSION = "poc-consent-1" as const;
/** 沿用擷取 prompt 的上限（packages/ai MAX_INPUT_CHARS） */
export const MAX_POC_TEXT_CHARS = 20000;
/** 手機端先縮圖；3MB 經 base64 約 4MB，仍低於 Vercel 函式 4.5MB 請求上限 */
export const MAX_POC_IMAGE_BYTES = 3 * 1024 * 1024;
