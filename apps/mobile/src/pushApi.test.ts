import { it, expect, vi } from "vitest";
import { pushApi } from "./pushApi";
const url = "https://example.invalid";
const key = "sb_publishable_demo";
const id = "00000000-0000-4000-8000-000000000010";
const session = { user: { id: "test" }, access_token: "demo" };
it("註冊只送裝置 token，以登入狀態識別收件人", async () => {
  const req = vi.fn().mockResolvedValue(Response.json(id));
  const record = await pushApi(url, key, req).register("test", session, "sample");
  expect(record).toMatchObject({ uid: "test", id });
  expect(record).not.toHaveProperty("token");
  expect(req.mock.calls[0][1].headers.Authorization).toBe("Bearer demo");
  expect(JSON.parse(req.mock.calls[0][1].body)).toEqual({ push_token: "sample" });
});
it("切換會員或未登入不送出註冊", async () => {
  const req = vi.fn();
  const api = pushApi(url, key, req);
  await expect(api.register("other", session, "test")).rejects.toThrow();
  await expect(api.register("test", null, "test")).rejects.toThrow();
  expect(req).not.toHaveBeenCalled();
});
it("登出後僅以原裝置撤銷識別碼重試，不傳登入金鑰", async () => {
  const req = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(true));
  const api = pushApi(url, key, req);
  await expect(api.revoke(id)).rejects.toThrow();
  await api.revoke(id);
  expect(req.mock.calls[1][1].headers.Authorization).toBeUndefined();
  expect(JSON.parse(req.mock.calls[1][1].body)).toEqual({ device_id: id });
});
