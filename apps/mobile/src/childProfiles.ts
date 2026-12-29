import type { Task } from "@famigo/core/src/review";
import { memberIcons } from "./memberIcons";

export type ChildProfile = { id: string; name: string; icon: string; taskIds: string[] };
export function parseChildren(value: unknown): ChildProfile[] {
  if (value === undefined) return [];
  const bad = Error("孩子檔案格式錯誤");
  if (!Array.isArray(value)) throw bad;
  const ids = new Set<string>(),
    links = new Set<string>();
  for (const p of value) {
    if (
      !p ||
      typeof p.id !== "string" ||
      !p.id ||
      ids.has(p.id) ||
      typeof p.name !== "string" ||
      !p.name.trim() ||
      !memberIcons.includes(p.icon) ||
      !Array.isArray(p.taskIds)
    )
      throw bad;
    ids.add(p.id);
    for (const id of p.taskIds) {
      if (typeof id !== "string" || links.has(id)) throw bad;
      links.add(id);
    }
  }
  return value;
}
export function linkChildren(profiles: ChildProfile[], tasks: Task[], changes = new Map<string, string>()) {
  const kept = new Set(tasks.map((t) => t.id));
  return profiles.map((p) => ({
    ...p,
    taskIds: [
      ...p.taskIds.filter((id) => kept.has(id) && !changes.has(id)),
      ...Array.from(changes)
        .filter(([id, child]) => kept.has(id) && child === p.id)
        .map(([id]) => id),
    ],
  }));
}
export function childFor(profiles: ChildProfile[], id: string) {
  return profiles.find((p) => p.taskIds.includes(id));
}

export function tasksForChild(tasks: Task[], profiles: ChildProfile[], child: string) {
  return tasks.filter((t) => (childFor(profiles, t.id)?.id ?? "") === child);
}
