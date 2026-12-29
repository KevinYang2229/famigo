import type { Task } from "@famigo/core/src/review";
import { localDraft } from "./familyAgent";
import { addFromDrafts } from "./taskStore";
import { platformOrigin } from "./platform";

export type Assignment = { revision: string; state: "pending" | "accepted" | "declined"; mine: boolean };
export type CloudTask = {
  assignment?: Assignment | null;
  id: string;
  title: string;
  date: string;
  owner: string;
  done: boolean;
};
export type Difference = { key: string; local?: Task; remote?: CloudTask; duplicate?: boolean };
const signature = (t: Task | CloudTask) => JSON.stringify([t.title.trim(), t.date || ""]);
export function compareTasks(tasks: Task[], rows: CloudTask[]) {
  const entries = new Map<string, Difference>();
  for (const local of tasks) {
    const key = signature(local);
    entries.set(key, { key, local, duplicate: entries.has(key) });
  }
  for (const remote of rows) {
    if (remote.owner) continue;
    const key = signature(remote);
    const prior = entries.get(key);
    entries.set(key, { ...prior, key, remote, duplicate: prior?.duplicate || !!prior?.remote });
  }
  return [...entries.values()].filter((d) => d.duplicate || !d.local || !d.remote || d.local.done !== d.remote.done);
}

export function applyCloud(tasks: Task[], remote: CloudTask) {
  if (remote.owner) return tasks;
  const matches = tasks.filter((t) => signature(t) === signature(remote));
  if (matches.length > 1) return tasks;
  if (matches.length) return tasks.map((t) => (t === matches[0] ? { ...t, done: remote.done } : t));
  const next = addFromDrafts(tasks, [localDraft(remote)]);
  next[next.length - 1].done = remote.done;
  return next;
}

export function uploadFields(uid: string, d: Difference) {
  if (!d.local || d.duplicate || d.remote?.owner) throw Error("選取的待辦無法上傳。");
  const { title, date, done } = d.local;
  return d.remote
    ? { uid, id: d.remote.id, previous: d.remote.done, done }
    : { uid, title: title.trim(), date: date || "", done };
}

export class SyncConflict extends Error {}
export async function syncRequest(
  base: string,
  uid: string,
  token: string,
  signal: AbortSignal,
  change?: Difference,
  request: typeof fetch = fetch,
): Promise<CloudTask[]> {
  const url = platformOrigin(base);
  if (!url || !uid || !token) throw Error("請重新登入。");
  const response = await request(url + "/api/tasks", {
    method: change ? "POST" : "GET",
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: change ? JSON.stringify(uploadFields(uid, change)) : undefined,
  });
  if (response.status === 409) throw new SyncConflict("雲端已有同名同日期待辦或狀態已變動，請重新比對。");
  if (response.status === 401 || response.status === 403) throw Error("請重新驗證會員身分。");
  if (response.status === 400 || response.status === 413) throw new SyncConflict("請檢查標題及日期，標題最多 500 字。");
  if (!response.ok) throw Error("同步未完成，請重新比對。");
  const data = await response.json();
  const rows = change ? [data?.row] : data?.rows;
  if (
    data?.uid !== uid ||
    !Array.isArray(rows) ||
    !rows.every(
      (t) =>
        typeof t?.id === "string" &&
        typeof t.title === "string" &&
        t.title.trim() &&
        typeof t.date === "string" &&
        typeof t.owner === "string" &&
        typeof t.done === "boolean",
    )
  )
    throw Error("無法核對雲端資料。");
  return rows;
}
