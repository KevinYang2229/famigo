import { it, expect, vi } from "vitest";
import { askAgent, localDraft, chatSpaces } from "./familyAgent";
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
    .mockResolvedValueOnce(
      Response.json({ reply: "嗨", remaining: 2, drafts: [{ ...candidate, date: "2026-02-30" }] }),
    );
  const send = () => askAgent(base, session, "嗨", "2026-12-28", [], signal, fetcher);
  expect(await send()).toBe(429);
  expect(await send()).toBe(502);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

const joined = "00000000-0000-4000-8000-000000000002";
const spaces = chatSpaces(session.user.id, {
  members: ["家庭成員"],
  memberDetails: [{ id: "other", nickname: "家庭成員" }],
  joined: [{ id: joined, nickname: "測試角色" }],
});
it("僅列自己的家庭與已加入的家庭，不把成員當成可查詢空間", () => {
  expect(spaces.map((s) => s.family)).toEqual([session.user.id, joined]);
  expect(chatSpaces(session.user.id)).toEqual([spaces[0]]);
});
it("查詢已加入的家庭時只傳同家庭最近六輪，不傳暱稱、其他家庭對話或本機資料", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ reply: "測試", remaining: 1, drafts: [] }));
  const history = Array.from({ length: 7 }, (_, i) => ({ family: joined, question: "Q" + i, answer: "A" }));
  await askAgent(
    base,
    session,
    "明天的行程",
    "2026-12-29",
    [...history, { question: "本機", answer: "舊資料" }, { family: "other", question: "別戶", answer: "私密" }],
    signal,
    fetcher,
    spaces[1],
  );
  const body = JSON.parse(fetcher.mock.calls[0][1].body);
  expect(body).toEqual({
    input: "明天的行程",
    today: "2026-12-29",
    family: joined,
    stream: false,
    history: history.slice(1).map(({ question, answer }) => ({ question, answer })),
  });
});
it("切回我的家庭不沿用其他家庭的歷史", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ reply: "測試", remaining: 1, drafts: [] }));
  await askAgent(
    base,
    session,
    "本週",
    "2026-12-29",
    [{ family: joined, question: "別戶", answer: "私密" }],
    signal,
    fetcher,
    spaces[0],
  );
  expect(JSON.parse(fetcher.mock.calls[0][1].body).history).toEqual([]);
});
it("切換帳號、識別碼錯誤或取消時不送出", async () => {
  const fetcher = vi.fn();
  for (const space of [
    { ...spaces[1], uid: "changed" },
    { ...spaces[1], family: "bad" },
  ]) {
    expect(await askAgent(base, session, "嗨", "2026-12-29", [], signal, fetcher, space)).toBe(403);
  }
  const c = new AbortController();
  c.abort();
  expect(await askAgent(base, session, "嗨", "2026-12-29", [], c.signal, fetcher, spaces[1])).toBe(499);
  expect(fetcher).not.toHaveBeenCalled();
});
it("權限已撤銷時不重送，也不自動改查我的家庭", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
  expect(await askAgent(base, session, "嗨", "2026-12-29", [], signal, fetcher, spaces[1])).toBe(403);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
