import { byDate, shiftDay } from "./calendar";
import { groupTasks, type Task } from "@famigo/core/src/review";
export function homeSummary(tasks: Task[], today: string) {
  const pending = tasks.filter((t) => !t.done);
  const groups = groupTasks(pending, today);
  const due = groups.soon.filter((t) => t.date === today);
  const upcoming = groups.soon.filter((t) => t.date !== today);
  const days = byDate(pending);
  const tomorrow = shiftDay(today, 1);
  const end = shiftDay(today, 6);
  const payments = groups.soon.filter((t) => t.type === "payment" && t.date! <= end);
  return {
    tomorrow,
    firstToday: days.get(today)?.[0],
    next: days.get(tomorrow) ?? [],
    payments,
    knownAmount: payments.reduce((sum, t) => sum + (t.amountMinor ?? 0), 0),
    unknownAmounts: payments.filter((t) => t.amountMinor == null).length,
    pending: pending.length,
    late: groups.overdue.length,
    today: due.length,
    preview: [...due, ...groups.overdue, ...upcoming, ...groups.later, ...groups.waiting, ...groups.undated].slice(0, 4),
  };
}
