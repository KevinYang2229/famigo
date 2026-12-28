import { platformOrigin } from "./platform";
import type { CloudTask } from "./taskSync";
export type Directory = { members: string[]; joined: { id: string; nickname: string }[] };
const validId = (id: unknown) => typeof id === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const named = (v: unknown) => typeof v === "string" && !!v.trim();
export async function sharedRequest(
  base: string,
  uid: string,
  token: string,
  signal: AbortSignal,
  family?: string,
  task?: CloudTask,
  request: typeof fetch = fetch,
): Promise<Directory | CloudTask[]> {
  const origin = platformOrigin(base);
  if (!origin || !token || !validId(uid) || (family !== undefined && !validId(family)) || (task && !family))
    throw Error("無法核對家庭。");
  const res = await request(origin + "/api/families" + (family ? "/" + family + "/tasks" : ""), {
    signal,
    redirect: "error",
    method: task ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: task ? JSON.stringify({ uid, family, id: task.id, previous: task.done, done: !task.done }) : undefined,
  });
  if (res.status === 409) throw Error("待辦已變動，請重新整理。");
  if (res.status === 403) throw Error("已無權限，請重新載入家庭清單。");
  if (!res.ok) throw Error("無法確認結果，請重新整理。");
  const data = await res.json();
  const invalid = Error("無法核對家庭資料。");
  if (data?.uid !== uid) throw invalid;
  if (!family) {
    if (
      !Array.isArray(data.members) ||
      !data.members.every(named) ||
      !Array.isArray(data.joined) ||
      !data.joined.every((f: Directory["joined"][number]) => validId(f?.id) && named(f.nickname))
    )
      throw invalid;
    return { members: data.members, joined: data.joined };
  }
  const rows = task ? [data.row] : data.rows;
  if (
    data.family !== family ||
    !Array.isArray(rows) ||
    !rows.every(
      (r: CloudTask) =>
        validId(r?.id) &&
        named(r.title) &&
        typeof r.owner === "string" &&
        typeof r.date === "string" &&
        typeof r.done === "boolean",
    ) ||
    (task && (rows[0].id !== task.id || rows[0].done === task.done))
  )
    throw invalid;
  return rows;
}
