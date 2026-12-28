import { it, expect, vi } from "vitest";
import { checkMembership, platformOrigin } from "./platform";
import { createMemberAuth } from "./memberAuth";

const base = "https://platform.example.invalid";
it("會員驗證只傳登入憑證，檢查本人身分及錯誤狀態", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ id: "u" }));
  expect(await checkMembership(base + "/", "demo", "u", request)).toBe("connected");
  expect(request).toHaveBeenCalledWith(
    base + "/api/me",
    expect.objectContaining({ headers: { Authorization: "Bearer demo" } }),
  );
  expect(request.mock.calls[0][1].body).toBeUndefined();
  for (const [status, state] of [
    [401, "expired"],
    [403, "suspended"],
    [503, "offline"],
    [200, "offline"],
  ] as const) {
    request.mockResolvedValueOnce(Response.json({ id: "other" }, { status }));
    expect(await checkMembership(base, "demo", "u", request)).toBe(state);
  }
  request.mockRejectedValueOnce(new Error());
  expect(await checkMembership(base, "demo", "u", request)).toBe("offline");
  expect(await checkMembership("http://bad.invalid", "demo", "u", request)).toBe("offline");
  expect(request).toHaveBeenCalledTimes(6);
});
it("以現有會員驗證碼登入，重新開啟保留登入，登出清除憑證", async () => {
  const memory = new Map<string, string>();
  const store = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
    removeItem: (k: string) => {
      memory.delete(k);
    },
  };
  const email = "demo@example.invalid";
  const fake = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(
      Response.json({
        access_token: "demo",
        refresh_token: "refresh",
        token_type: "bearer",
        expires_in: 3600,
        user: { id: "u", email },
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const create = () => createMemberAuth("https://auth.example.invalid", "sb_publishable_test", store, fake)!;
  const auth = create();
  expect((await auth.signInWithOtp({ email, options: { shouldCreateUser: false } })).error).toBeNull();
  expect(JSON.parse(fake.mock.calls[0][1].body).create_user).toBe(false);
  expect((await auth.verifyOtp({ email, token: "123456", type: "email" })).data.session?.user.id).toBe("u");
  const again = create();
  expect((await again.getSession()).data.session?.user.id).toBe("u");
  expect((await again.signOut({ scope: "local" })).error).toBeNull();
  expect((await create().getSession()).data.session).toBeNull();
  expect(fake).toHaveBeenCalledTimes(3);
});

it("僅開發版允許本機 3001，拒絕外部明文網址", () => {
  const local = "http://127.0.0.1:3001";
  expect(platformOrigin(local, true)).toBe(local);
  expect(platformOrigin(local, false)).toBe("");
  expect(platformOrigin("http://example.invalid:3001", true)).toBe("");
  expect(platformOrigin(local + "@example.invalid", true)).toBe("");
});
