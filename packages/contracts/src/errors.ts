import { z } from "zod";

/** docs/05 錯誤格式 {code,message,requestId}。跨租戶一律回 404，避免洩漏存在性。 */
export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  QUOTA_EXCEEDED: 429,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
} as const;

export const ApiErrorCode = z.enum(Object.keys(ERROR_STATUS) as [keyof typeof ERROR_STATUS, ...(keyof typeof ERROR_STATUS)[]]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiErrorSchema = z.object({
  code: ApiErrorCode,
  message: z.string(),
  requestId: z.string().min(1),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const httpStatusFor = (code: ApiErrorCode): number => ERROR_STATUS[code];
