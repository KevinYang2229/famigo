import { byDate, shiftDay } from "./calendar";
import type { CloudTask } from "./taskSync";
import type { Directory } from "./sharedTasks";

export function familyChoices(uid: string, directory: Directory) {
  return [
    { id: uid, label: "我的家庭" },
    ...directory.joined.map((f) => ({ id: f.id, label: "家庭 " + f.id.slice(-6) + " · " + f.nickname })),
  ];
}

export function waitingForMe(row: CloudTask) {
  return !row.done && row.assignment?.mine && row.assignment.state === "pending";
}

export function familyFeed(family: string, rows: CloudTask[], today: string, read: ReadonlySet<string>) {
  const tomorrow = shiftDay(today, 1);
  const dates = byDate(rows);
  const notices = rows
    .flatMap((row) => {
      if (row.done) return [];
      const due = !row.date
        ? ""
        : row.date < today
          ? "已逾期"
          : row.date === today
            ? "今天到期"
            : row.date === tomorrow
              ? "明天到期"
              : "";
      const pending = waitingForMe(row);
      if (!due && !pending) return [];
      const reason = [pending ? "待我回覆" : "", due].filter(Boolean).join(" · ");
      const key = JSON.stringify([family, row.id, row.assignment?.revision, row.date, reason]);
      return [{ row, reason, key, unread: !read.has(key) }];
    })
    .sort(
      (a, b) =>
        Number(!!waitingForMe(b.row)) - Number(!!waitingForMe(a.row)) ||
        (a.row.date || "9999").localeCompare(b.row.date || "9999"),
    );
  const summary = {
    today: (dates.get(today) ?? []).filter(row => !row.done).length,
    tomorrow: (dates.get(tomorrow) ?? []).filter(row => !row.done).length,
    late: rows.filter(row => !row.done && row.date && row.date < today).length,
    pending: rows.filter(waitingForMe).length,
  };
  return { summary, dates, notices, unread: notices.filter((n) => n.unread).length };
}
