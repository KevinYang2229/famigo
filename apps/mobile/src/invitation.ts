import { platformOrigin } from "./platform";
export type Action =
  | { action: "create" }
  | { action: "revoke"; code: string }
  | { action: "join"; code: string; nickname: string };
export type Invite = { code: string; expiresAt: string };
export const isCode = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export async function invitation(
  base: string,
  uid: string,
  token: string,
  signal: AbortSignal,
  input: Action,
  request: typeof fetch = fetch,
): Promise<Invite | string | null> {
  const origin = platformOrigin(base);
  if (!origin || !token || !isCode(uid)) throw Error("請重新登入。");
  if (input.action !== "create" && !isCode(input.code)) throw Error("請貼上完整的家庭邀請碼。");
  if (input.action === "join" && (!input.nickname.trim() || [...input.nickname.trim()].length > 32))
    throw Error("暱稱請填 1 至 32 個字。");
  const res = await request(origin + "/api/families/invite", {
    method: "POST",
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, uid }),
  });
  if (res.status === 410) throw Error("邀請碼無效、已過期、已使用或屬於自己。");
  if (res.status === 409)
    throw Error(input.action === "join" ? "你已加入這個家庭，請重新載入家庭。" : "邀請狀態已變更，請重新取得。");
  if ([401, 403].includes(res.status)) throw Error("請重新驗證會員身分。");
  if (!res.ok) throw Error("無法確認結果，請重新載入家庭或查詢邀請碼。");
  const data = await res.json();
  if (data?.uid === uid) {
    if (
      input.action === "create" &&
      isCode(data.code) &&
      typeof data.expiresAt === "string" &&
      Number.isFinite(Date.parse(data.expiresAt))
    )
      return { code: data.code, expiresAt: data.expiresAt };
    if (input.action === "join" && isCode(data.family) && data.family !== uid) return data.family;
    if (input.action === "revoke" && data.revoked === true) return null;
  }
  throw Error("無法核對家庭邀請結果。");
}
