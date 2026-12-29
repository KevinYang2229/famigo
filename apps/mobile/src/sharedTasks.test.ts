import { expect, it, vi } from "vitest";
import { sharedRequest, changeMembership } from "./sharedTasks";
const uid = "00000000-0000-4000-8000-000000000001",
  family = "00000000-0000-4000-8000-000000000002";
const args = ["https://example.invalid", uid, "token", new AbortController().signal] as const;
const task = { id: "00000000-0000-4000-8000-000000000003", title: "測試", owner: "成員", date: "", done: false };
it("讀取自己的成員與已加入家庭，拒絕不同帳號", async () => {
  const directory = { members: ["成員"], joined: [{ id: family, nickname: "本人" }] };
  for (const id of [uid, family]) {
    const result = sharedRequest(...args, undefined, undefined, async () => Response.json({ uid: id, ...directory }));
    if (id === uid) await expect(result).resolves.toEqual(directory);
    else await expect(result).rejects.toThrow();
  }
});
it("不同家庭回應與已撤銷權限不能顯示", async () => {
  for (const response of [Response.json({ uid, family: uid, rows: [task] }), new Response(null, { status: 403 })])
    await expect(sharedRequest(...args, family, undefined, async () => response)).rejects.toThrow();
});
it("勾選只傳識別碼和前後狀態，核對回傳項目", async () => {
  const row = { ...task, done: true };
  const request = vi.fn(async (_url: unknown, _opts?: RequestInit) => Response.json({ uid, family, row }));
  await expect(sharedRequest(...args, family, task, request)).resolves.toEqual([row]);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({
    uid,
    family,
    id: task.id,
    previous: false,
    done: true,
  });
  await expect(
    sharedRequest(...args, family, task, async () => Response.json({ uid, family, row: task })),
  ).rejects.toThrow();
});
it("同名成員以帳號區分，移除只傳指定 ID", async () => {
  const memberDetails = [family, task.id].map((id) => ({ id, nickname: "測試" }));
  const list = { joined: [], members: ["測試", "測試"], memberDetails };
  await expect(sharedRequest(...args, undefined, undefined, async () => Response.json({ uid, ...list }))).resolves.toEqual(
    list,
  );
  const change = { action: "remove", target: task.id } as const;
  const request = vi.fn(async (_u: unknown, options?: RequestInit) => Response.json(JSON.parse(String(options?.body))));
  await changeMembership(...args, change, request);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ uid, ...change });
});
it("禁止退出自己的家庭，拒絕不符的回應與重送", async () => {
  const request = vi.fn(async () => Response.json({ uid, target: family, action: "remove" }));
  await expect(changeMembership(...args, { action: "leave", target: uid }, request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  await expect(changeMembership(...args, { action: "leave", target: family }, request)).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});
it("共享新增綁定家庭及負責人，拒絕錯誤回應", async () => {
  const draft = { action: "create", title: "測試", date: "", assignee: uid } as const;
  const row = { ...task, owner: "測試 · " + uid.slice(-6) };
  const request = vi.fn(async (_url: unknown, _opts?: RequestInit) => Response.json({ uid, family, row }));
  await expect(sharedRequest(...args, family, draft, request)).resolves.toEqual([row]);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ ...draft, uid, family, done: false });
  await expect(
    sharedRequest(...args, family, draft, async () => Response.json({ uid, family, row: task })),
  ).rejects.toThrow();
});
it("拒絕跨家庭指派及不存在的日期", async () => {
  const draft = { action: "create", title: "測試", date: "", assignee: null } as const;
  const request = vi.fn();
  for (const bad of [
    { ...draft, assignee: task.id },
    { ...draft, date: "2027-02-29" },
    { ...draft, title: " " },
  ])
    await expect(sharedRequest(...args, family, bad, request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
it("重新編輯保留原負責人和完成狀態，拒絕不同項目", async () => {
  const original = { ...task, done: true };
  const change = { action: "edit", original, title: "修改", date: "", assignee: "keep" } as const;
  const row = { ...original, title: "修改" };
  const request = vi.fn(async (_url: unknown, _opts?: RequestInit) => Response.json({ uid, family, action: "edit", row }));
  await expect(sharedRequest(...args, family, change, request)).resolves.toEqual([row]);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ uid, family, ...change });
  for (const bad of [
    { ...row, id: uid },
    { ...row, owner: "" },
    { ...row, done: false },
  ])
    await expect(
      sharedRequest(...args, family, change, async () => Response.json({ uid, family, action: "edit", row: bad })),
    ).rejects.toThrow();
});
it("刪除需核對原始資料，衝突不重送", async () => {
  const change = { action: "delete", original: task } as const;
  const request = vi.fn(async () => new Response(null, { status: 409 }));
  await expect(sharedRequest(...args, family, change, request)).rejects.toThrow("待辦已變動");
  expect(request).toHaveBeenCalledTimes(1);
  await expect(
    sharedRequest(...args, family, change, async () => Response.json({ uid, family, action: "delete", row: task })),
  ).resolves.toEqual([task]);
});

it("只有本人能回覆待處理指派，成功時須核對新版本與結果", async () => {
  const original = { ...task, assignment: { mine: true, state: "pending" as const, revision: family } };
  const accepted = { ...original, assignment: { mine: true, state: "accepted", revision: uid } };
  const change = { action: "accept" as const, original };
  const response = (row: unknown) => Response.json({ uid, family, action: "accept", row });
  const send = vi.fn(async () => response(accepted));
  for (const bad of [
    { ...original, done: true },
    { ...original, assignment: undefined },
    { ...original, assignment: { ...original.assignment, mine: false } },
    { ...original, assignment: { ...original.assignment, state: "declined" as const } },
  ])
    await expect(sharedRequest(...args, family, { ...change, original: bad }, send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await expect(sharedRequest(...args, family, change, send)).resolves.toEqual([accepted]);
  for (const bad of [
    original,
    { ...accepted, title: "變更" },
    { ...accepted, assignment: { ...accepted.assignment, revision: family } },
    { ...accepted, assignment: { ...accepted.assignment, mine: false } },
  ])
    await expect(sharedRequest(...args, family, change, async () => response(bad))).rejects.toThrow();
});
it("拒絕後核對回覆，舊版本衝突不自動重送", async () => {
  const original = { ...task, assignment: { mine: true, state: "pending" as const, revision: family } };
  const row = { ...original, assignment: { mine: true, state: "declined", revision: uid } };
  const change = { action: "decline" as const, original };
  const send = vi.fn(async () => Response.json({ uid, family, action: "decline", row }));
  await expect(sharedRequest(...args, family, change, send)).resolves.toEqual([row]);
  const stale = vi.fn(async () => new Response(null, { status: 409 }));
  await expect(sharedRequest(...args, family, change, stale)).rejects.toThrow("重新整理");
  expect(stale).toHaveBeenCalledTimes(1);
});
