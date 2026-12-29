import { ExtractionResultSchema } from "@famigo/contracts/src/extraction";
import type { MyInput, PocResult } from "@famigo/contracts/src/poc-client";
import { platformOrigin } from "./platform";

export type NoticeResult = Omit<PocResult, "usage"> &
  ({ remaining: number } | { usage: PocResult["usage"] });
type Session = { user: { id: string }; access_token: string };
const errors: Record<number, string> = {
  400: "請重新確認本次通知及同意內容。",
  401: "登入已失效，請重新驗證會員。",
  403: "此帳號暫時無法使用通知整理。",
  413: "文字請限制在 20,000 字內，照片上限 3 MB。",
  415: "請使用 JPEG 照片。",
  429: "AI 額度已用完，請稍後再試。",
  503: "會員通知服務暫時無法使用，請稍後重試。",
};
export async function memberNotice(
  base: string,
  uid: string,
  session: Session | null,
  input: MyInput,
  referenceDate: string,
  consent: boolean,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<NoticeResult> {
  const origin = platformOrigin(base);
  if (!consent || signal.aborted) throw Error(errors[400]);
  if (!origin || !uid || !session?.access_token || session.user.id !== uid)
    throw Error(errors[401]);
  const response = await request(origin + "/api/notices/extract", {
    method: "POST",
    redirect: "error",
    signal,
    headers: {
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...input,
      referenceDate,
      consent: true,
      consentVersion: "member-claude-1",
    }),
  });
  if (!response.ok)
    throw Error(errors[response.status] ?? "無法整理通知，請稍後重試。");
  const data = await response.json();
  const parsed = ExtractionResultSchema.safeParse(data?.result);
  if (
    !parsed.success ||
    !Number.isInteger(data.remaining) ||
    data.remaining < 0 ||
    !Array.isArray(data.issues) ||
    typeof data.requestId !== "string"
  )
    throw Error("通知結果不完整，請重新整理。");
  return {
    result: parsed.data,
    issues: data.issues,
    requestId: data.requestId,
    remaining: data.remaining,
    quality: data.quality === "low" ? "low" : undefined,
  };
}
export function noticeError(e: unknown) {
  return e instanceof Error && Object.values(errors).includes(e.message)
    ? e.message
    : "無法整理通知，請檢查連線後再試。";
}
