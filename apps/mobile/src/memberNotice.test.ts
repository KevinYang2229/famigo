import { expect, it, vi } from "vitest";
import { draftsFrom } from "@famigo/core/src/review";
import { memberNotice } from "./memberNotice";
import { addFromDrafts, normDate, reviewNotice, toggleTask } from "./taskStore";
import { planReminders } from "./reminders";

const base = "https://platform.invalid";
const session = { user: { id: "a" }, access_token: "synthetic" };
const input = { kind: "text", text: "2026年12月30日繳交350元" } as const;
const date = "2026-12-29";
const signal = new AbortController().signal;
it("未同意、工作區切換、無會員或非 HTTPS 時不送出", async () => {
  const request = vi.fn();
  for (const [host, uid, login, consent] of [
    [base, "a", session, false],
    [base, "b", session, true],
    [base, "a", null, true],
    ["http://external.invalid", "a", session, true],
  ] as const) {
    await expect(
      memberNotice(host, uid, login, input, date, consent, signal, request),
    ).rejects.toThrow();
  }
  expect(request).not.toHaveBeenCalled();
});
it("額度耗盡不會自動改走邀請碼或重送", async () => {
  const request = vi.fn(async () => new Response(null, { status: 429 }));
  await expect(
    memberNotice(base, "a", session, input, date, true, signal, request),
  ).rejects.toThrow(/額度/);
  expect(request).toHaveBeenCalledTimes(1);
});
it("會員整理 → 核對 → 去重 → 提醒 → 完成取消提醒", async () => {
  const item = {
    type: "payment",
    title: "繳費",
    evidence: input.text,
    dueDate: "2026-12-30",
    amountMinor: 35000,
    currency: "TWD",
    missingFields: [],
    needsReview: false,
  };
  const result = await memberNotice(
    base,
    "a",
    session,
    input,
    date,
    true,
    signal,
    async (url, init) => {
      expect(url).toBe(base + "/api/notices/extract");
      expect(init?.headers).toEqual({
        Authorization: "Bearer synthetic",
        "Content-Type": "application/json",
      });
      expect(JSON.parse(String(init?.body))).toEqual({
        ...input,
        referenceDate: date,
        consent: true,
        consentVersion: "member-claude-1",
      });
      return Response.json({
        requestId: "test",
        remaining: 4,
        issues: [],
        result: { schemaVersion: "1", items: [item, item], warnings: [] },
      });
    },
  );
  const drafts = draftsFrom(result.result);
  const reviewed = reviewNotice([], drafts);
  expect(reviewed.map((d) => d.include)).toEqual([true, false]);
  const tasks = addFromDrafts([], reviewed);
  expect(tasks).toHaveLength(1);
  const now = Date.parse("2026-12-29T12:00:00+08:00");
  expect(planReminders(tasks, now)).toHaveLength(2);
  const done = toggleTask(tasks, tasks[0]!.id);
  expect(planReminders(done, now)).toEqual([]);
  expect(addFromDrafts(done, reviewNotice(done, drafts))).toEqual(done);
  expect(
    reviewNotice(done, [{ ...drafts[0]!, amountMinor: 100 }])[0]?.include,
  ).toBe(true);
});
it("閏年檢查與無效日期", () => {
  expect(normDate("2026-02-29")).toBeUndefined();
  expect(normDate("2028-02-29")).toBe("2028-02-29");
});
