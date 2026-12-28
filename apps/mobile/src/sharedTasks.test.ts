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
