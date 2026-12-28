import type { Task } from "@famigo/core/src/review";
import type { CloudTask, Difference } from "./taskSync";
type Link = { localId: string; cloudId?: string; done?: boolean; conflict?: boolean };
export type AutoSync = { enabled: boolean; links: Link[] };
export const off: AutoSync = { enabled: false, links: [] };
export type Change = "local" | "download" | "import";

export function track(auto: AutoSync, before: Task[], after: Task[], change: Change): AutoSync {
  if (!auto.enabled) return off;
  const old = new Map(before.map((t) => [t.id, t]));
  const links = new Map(auto.links.map((l) => [l.localId, l]));
  const next: Link[] = [];
  for (const task of after) {
    const prior = old.get(task.id);
    if (!prior) {
      if (change === "local") next.push({ localId: task.id });
      continue;
    }
    const link = links.get(task.id);
    if (!link || prior.title !== task.title || prior.date !== task.date) continue;
    if (change === "download" && prior.done !== task.done) continue;
    next.push(link);
  }
  return { enabled: true, links: next };
}

export function pending(auto: AutoSync, tasks: Task[]): Difference[] {
  if (!auto.enabled) return [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const queue: Difference[] = [];
  for (const link of auto.links) {
    const local = byId.get(link.localId);
    if (!local || link.conflict || link.done === local.done) continue;
    const remote =
      link.cloudId && link.done !== undefined
        ? { id: link.cloudId, title: local.title, date: local.date || "", owner: "", done: link.done }
        : undefined;
    queue.push({ key: local.id, local, remote });
  }
  return queue;
}

export function settle(auto: AutoSync, change: Difference, row?: CloudTask): AutoSync {
  const local = change.local!;
  const matches =
    row &&
    row.title === local.title.trim() &&
    row.date === (local.date || "") &&
    row.done === local.done &&
    !row.owner &&
    (!change.remote || change.remote.id === row.id);
  return {
    ...auto,
    links: auto.links.map((link) =>
      link.localId !== local.id
        ? link
        : matches
          ? { localId: link.localId, cloudId: row.id, done: row.done }
          : { ...link, conflict: true },
    ),
  };
}
