import type { CloudTask } from "./taskSync";

export type Filters = {
  status: "all" | "open" | "done";
  due: "all" | "late" | "today" | "future" | "none";
  owner: string | null;
};
export const allTasks: Filters = { status: "all", due: "all", owner: null };

export function sharedSummary(rows: CloudTask[], today: string, filters: Filters) {
  const overdue = (t: CloudTask) => !t.done && !!t.date && t.date < today;
  const completed = rows.filter((t) => t.done).length;
  const late = rows.filter(overdue).length;
  const owners = new Map<string, number>();
  for (const row of rows) owners.set(row.owner, (owners.get(row.owner) ?? 0) + 1);
  const visible = rows.filter((t) => {
    if (filters.owner !== null && filters.owner !== t.owner) return false;
    if (filters.status !== "all" && t.done !== (filters.status === "done")) return false;
    switch (filters.due) {
      case "today":
        return t.date === today;
      case "late":
        return overdue(t);
      case "future":
        return t.date > today;
      case "none":
        return !t.date;
      default:
        return true;
    }
  });
  return {
    visible,
    owners,
    completed,
    open: rows.length - completed,
    late,
    total: rows.length,
    percent: rows.length ? Math.round((100 * completed) / rows.length) : 0,
  };
}
