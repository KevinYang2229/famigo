import { it, expect, vi } from "vitest";
import { invitation } from "./invitation";
const uid = "00000000-0000-4000-8000-000000000001",
  code = "00000000-0000-4000-8000-000000000002";
const args = ["https://example.invalid", uid, "token", new AbortController().signal] as const;
it("取得邀請碼會核對帳號與期限格式", async () => {
  const expiresAt = "2099-01-01T00:00:00Z";
  await expect(
    invitation(...args, { action: "create" }, async () => Response.json({ uid, code, expiresAt })),
  ).resolves.toEqual({ code, expiresAt });
  for (const row of [
    { uid: code, code, expiresAt },
    { uid, code },
  ])
    await expect(invitation(...args, { action: "create" }, async () => Response.json(row))).rejects.toThrow();
});
it("拒絕不完整代碼及過長暱稱，代碼不出現在網址", async () => {
  const request = vi.fn(async (_url: unknown, _options?: RequestInit) => Response.json({ uid, family: code }));
  const input = { action: "join", nickname: "測試", code } as const;
  for (const bad of [
    { ...input, code: "123456" },
    { ...input, nickname: "字".repeat(33) },
  ])
    await expect(invitation(...args, bad, request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  await expect(invitation(...args, input, request)).resolves.toBe(code);
  expect(request.mock.calls[0][0]).toBe("https://example.invalid/api/families/invite");
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ ...input, uid });
});
it("失效邀請不重送，撤銷須明確確認", async () => {
  const request = vi.fn(async () => new Response(null, { status: 410 }));
  await expect(invitation(...args, { action: "join", code, nickname: "測試" }, request)).rejects.toThrow("已過期");
  expect(request).toHaveBeenCalledTimes(1);
  await expect(
    invitation(...args, { action: "revoke", code }, async () => Response.json({ uid, revoked: true })),
  ).resolves.toBeNull();
});
