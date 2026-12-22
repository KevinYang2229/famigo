/**
 * D-15 本機提醒的排程規則（純函式）。時間以台灣時間計算。
 * 依 docs/12：鎖屏預設不顯示兒童姓名、金額 → 通知只寫件數，不寫事項名稱。
 */
import type { Task } from "@famigo/core/src/review";

export interface Reminder {
  id: string;
  /** epoch ms */
  at: number;
  title: string;
  body: string;
}

/** iOS 同時最多 64 個待發通知，留一點餘裕 */
const MAX = 60;
const tw = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+08:00`);
const prevDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

export function planReminders(tasks: Task[], now = Date.now()): Reminder[] {
  const open = tasks.filter((t) => !t.done && t.date);
  const perDay = new Map<string, number>();
  for (const t of open) perDay.set(t.date!, (perDay.get(t.date!) ?? 0) + 1);

  const out: Reminder[] = [];
  for (const [date, n] of perDay) {
    out.push({ id: `eve-${date}`, at: tw(prevDay(date), "20:00"), title: "Famigo", body: `明天有 ${n} 件事要處理` });
    out.push({ id: `day-${date}`, at: tw(date, "07:30"), title: "Famigo", body: `今天有 ${n} 件事要處理` });
  }
  for (const t of open) {
    if (t.type === "event" && t.time) out.push({ id: `ev-${t.id}`, at: tw(t.date!, t.time) - 3600000, title: "Famigo", body: "1 小時後有行程" });
  }
  return out
    .filter((r) => r.at > now)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    .slice(0, MAX);
}
