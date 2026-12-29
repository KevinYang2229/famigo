import { platformOrigin } from "./platform";
import type { CloudTask } from "./taskSync";
type Details = { title: string; date: string; assignee: string | null };
export type NewShared =
  | ({ action: "create" } & Details)
  | ({ action: "edit"; original: CloudTask } & Details)
  | { action: "delete" | "accept" | "decline"; original: CloudTask };
export type Directory = {
  members: string[];
  memberDetails?: { id: string; nickname: string }[];
  joined: { id: string; nickname: string }[];
};
const validId = (id: unknown) => typeof id === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const named = (v: unknown) => typeof v === "string" && !!v.trim();
export async function sharedRequest(
  base: string,
  uid: string,
  token: string,
  signal: AbortSignal,
  family?: string,
  task?: CloudTask | NewShared,
  request: typeof fetch = fetch,
): Promise<Directory | CloudTask[]> {
  const origin = platformOrigin(base);
  if (!origin || !token || !validId(uid) || (family !== undefined && !validId(family)) || (task && !family))
    throw Error("無法核對家庭。");
  const draft = task && "action" in task ? task : undefined;
  if (draft && draft.action !== "create" && !validId(draft.original?.id)) throw Error("無法核對原始待辦。");
  const reply = draft && (draft.action === "accept" || draft.action === "decline") ? draft : undefined;
  if (
    reply &&
    (reply.original.done ||
      !reply.original.assignment?.mine ||
      reply.original.assignment.state !== "pending" ||
      !validId(reply.original.assignment.revision))
  )
    throw Error("這項指派已無法回覆，請重新整理。");
  if (draft && "title" in draft) {
    if (!draft.title.trim() || draft.title.length > 500) throw Error("請輸入 1 至 500 字的標題。");
    if (
      draft.date &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
        !Number.isFinite(Date.parse(draft.date)) ||
        !new Date(draft.date).toISOString().startsWith(draft.date))
    )
      throw Error("日期請填有效的 YYYY-MM-DD 或留空。");
    if (
      !(draft.action === "edit" && draft.assignee === "keep") &&
      draft.assignee !== null &&
      (!validId(draft.assignee) || (family !== uid && draft.assignee !== uid))
    )
      throw Error("請重新選擇負責人。");
  }
  const res = await request(origin + "/api/families" + (family ? "/" + family + "/tasks" : ""), {
    signal,
    redirect: "error",
    method: task ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body:
      task && "action" in task
        ? task.action !== "create"
          ? JSON.stringify({ uid, family, ...task })
          : JSON.stringify({
              uid,
              family,
              action: "create",
              title: task.title.trim(),
              date: task.date,
              assignee: task.assignee,
              done: false,
            })
        : task
          ? JSON.stringify({ uid, family, id: task.id, previous: task.done, done: !task.done })
          : undefined,
  });
  if (res.status === 503) {
    const code = (await res.json().catch(() => null))?.error;
    if (code === "migration_020") throw Error("請先套用資料庫更新 020。");
    if (code === "migration_019") throw Error("請先套用資料庫更新 019。");
  }
  if (res.status === 409)
    throw Error(draft?.action === "create" ? "待辦已存在或成員資格已變動，請重新整理。" : "待辦已變動，請重新整理。");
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
    const details = data.memberDetails;
    if (
      details !== undefined &&
      (!Array.isArray(details) ||
        details.length !== data.members.length ||
        !details.every(
          (m: { id: string; nickname: string }, i: number) =>
            validId(m?.id) && m.id !== uid && m.nickname === data.members[i],
        ))
    )
      throw invalid;
    return { members: data.members, joined: data.joined, memberDetails: details };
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
        typeof r.done === "boolean" &&
        (r.assignment == null ||
          (validId(r.assignment.revision) &&
            typeof r.assignment.mine === "boolean" &&
            ["pending", "accepted", "declined"].includes(r.assignment.state))),
    ) ||
    (draft &&
      draft.action !== "create" &&
      (data.action !== draft.action || rows[0].id !== draft.original.id || rows[0].done !== draft.original.done)) ||
    (reply &&
      (rows[0].assignment?.mine !== true ||
        rows[0].assignment.revision === reply.original.assignment?.revision ||
        rows[0].assignment.state !== (reply.action === "accept" ? "accepted" : "declined"))) ||
    ((draft?.action === "delete" || reply) &&
      draft &&
      "original" in draft &&
      (rows[0].title !== draft.original.title ||
        rows[0].owner !== draft.original.owner ||
        rows[0].date !== draft.original.date)) ||
    (draft &&
      "title" in draft &&
      (rows[0].title !== draft.title.trim() ||
        rows[0].date !== draft.date ||
        (draft.action === "create" && rows[0].done) ||
        (draft.action === "edit" && draft.assignee === "keep"
          ? rows[0].owner !== draft.original.owner
          : draft.assignee === null
            ? rows[0].owner !== ""
            : draft.assignee === family
              ? rows[0].owner !== "家庭管理者"
              : !rows[0].owner.endsWith(" · " + draft.assignee.slice(-6))))) ||
    (task && "id" in task && (rows[0].id !== task.id || rows[0].done === task.done))
  )
    throw invalid;
  return rows;
}

export type MembershipChange = { action: "leave" | "remove"; target: string };
export async function changeMembership(
  base: string,
  uid: string,
  token: string,
  signal: AbortSignal,
  { action, target }: MembershipChange,
  request: typeof fetch = fetch,
) {
  const origin = platformOrigin(base);
  if (!origin || !token || !validId(uid) || !validId(target) || uid === target) throw Error("請重新核對家庭成員。");
  const res = await request(origin + "/api/families/membership", {
    method: "POST",
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ uid, action, target }),
  });
  if (res.status === 409) throw Error("成員資格已變動，請重新載入家庭。");
  if (res.status === 401 || res.status === 403) throw Error("請重新驗證會員身分。");
  if (!res.ok) throw Error("無法確認操作結果，請重新載入家庭。");
  const data = await res.json();
  if (data?.uid !== uid || data.action !== action || data.target !== target)
    throw Error("無法確認操作結果，請重新載入家庭。");
}
