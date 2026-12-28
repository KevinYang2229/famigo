import { groupTasks, type Task } from "@famigo/core/src/review";
export function homeSummary(tasks: Task[], today: string) {
  const pending = tasks.filter((t) => !t.done);
  const groups = groupTasks(pending, today);
  const due = groups.soon.filter((t) => t.date === today);
  const upcoming = groups.soon.filter((t) => t.date !== today);
  return {
    pending: pending.length,
    late: groups.overdue.length,
    today: due.length,
    preview: [...due, ...groups.overdue, ...upcoming, ...groups.later, ...groups.waiting, ...groups.undated].slice(0, 4),
  };
}
