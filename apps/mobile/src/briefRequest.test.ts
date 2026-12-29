import { it, expect, vi } from "vitest";
import { dailyQuestion, requestBrief } from "./briefRequest";
const base = "https://example.invalid";
const session = { user: { id: "test" }, access_token: "synthetic" };
const space = { uid: "test", family: "00000000-0000-4000-8000-000000000002", label: "合成家庭" };
const today = "2026-12-31";
const signal = new AbortController().signal;
it("明天的日期跨年與閏年", () => {
  expect(dailyQuestion(today)).toContain("2027-01-01");
  expect(dailyQuestion("2028-02-28")).toContain("2028-02-29");
});
it("僅查所選家庭，不傳標籤或對話，不接受建立待辦的草稿", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(
      Response.json({ reply: "測試摘要", remaining: 3, drafts: [{ title: "草稿", date: "", owner: "" }] }),
    );
  const result = await requestBrief(base, space, session, "  測試問題  ", today, signal, request, vi.fn());
  expect(request).toHaveBeenCalledOnce();
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
    input: "測試問題",
    family: space.family,
    history: [],
    stream: true,
    today,
  });
  expect(result).toEqual({ reply: "測試摘要", remaining: 3 });
});
it("未登入、切換會員、空白問題及取消均不呼叫模型", async () => {
  const request = vi.fn();
  const send = (s: typeof session | null, input = "問題", abort = signal) =>
    requestBrief(base, space, s, input, today, abort, request, vi.fn());
  expect(await send(null)).toBe(401);
  expect(await send({ ...session, user: { id: "other" } })).toBe(401);
  expect(await send(session, "  ")).toBe(400);
  expect(await send(session, "問題", AbortSignal.abort())).toBe(499);
  expect(request).not.toHaveBeenCalled();
});
it("拒絕存取時不改查其他家庭、不重送", async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
  expect(await requestBrief(base, space, session, "問題", today, signal, request, vi.fn())).toBe(403);
  expect(request).toHaveBeenCalledOnce();
});
