import { it, expect, vi } from "vitest";
import { askAgent, localDraft } from "./familyAgent";
import { addFromDrafts } from "./taskStore";
const base = "https://platform.example.invalid";
const session = { access_token: "demo", user: { id: "member" } };
const candidate = { title: "帶水壺", date: "", owner: "小安" };
const signal = new AbortController().signal;
it("個人空間僅傳最近六輪，回覆草稿轉成本機清單", async () => {
  const turns = Array.from({ length: 7 }, (_, i) => ({ question: String(i), answer: "好", private: "device-only" }));
  const fetcher = vi
    .fn()
    .mockResolvedValue(Response.json({ reply: "請確認", remaining: 8, drafts: [{ ...candidate, source: "private" }] }));
  const result = await askAgent(base, session, " 嗨 ", "2026-12-28", turns, signal, fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBe(base + "/api/family-agent");
  expect(options.headers.Authorization).toBe("Bearer demo");
  expect(JSON.parse(options.body)).toEqual({
    input: "嗨",
    today: "2026-12-28",
    family: "member",
    stream: false,
    history: turns.slice(1).map(({ question, answer }) => ({ question, answer })),
  });
  expect(result).toEqual({ reply: "請確認", remaining: 8, drafts: [candidate] });
  expect(addFromDrafts([], [localDraft(candidate)])[0]).toMatchObject({
    title: "帶水壺",
    date: null,
    done: false,
    type: "checklist",
  });
});
it("額度不足不重送，無效日期不可建立待辦", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ reply: "嗨", remaining: 2, drafts: [{ ...candidate, date: "2026-02-30" }] }));
  const send = () => askAgent(base, session, "嗨", "2026-12-28", [], signal, fetcher);
  expect(await send()).toBe(429);
  expect(await send()).toBe(502);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
