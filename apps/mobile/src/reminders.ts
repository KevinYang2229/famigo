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

export const reminderChoices = {
  eve: ["", "18:00", "19:00", "20:00", "21:00"],
  day: ["", "06:30", "07:00", "07:30", "08:00", "09:00"],
  event: ["", "15", "30", "60"],
} as const;
export type Preferences = { [K in keyof typeof reminderChoices]: (typeof reminderChoices)[K][number] };
export const defaults: Preferences = { eve: "20:00", day: "07:30", event: "60" };
export function parsePreferences(raw: string): Preferences {
  const data = JSON.parse(raw);
  if (
    !data ||
    !Object.entries(reminderChoices).every(([k, choices]) => (choices as readonly string[]).includes(data[k]))
  )
    throw Error("提醒設定格式錯誤");
  return { eve: data.eve, day: data.day, event: data.event };
}
export function planReminders(tasks: Task[], now = Date.now(), prefs: Preferences = defaults): Reminder[] {
  const open = tasks.filter((t) => !t.done && t.date);
  const perDay = new Map<string, number>();
  for (const t of open) perDay.set(t.date!, (perDay.get(t.date!) ?? 0) + 1);

  const out: Reminder[] = [];
  for (const [date, n] of perDay) {
    if (prefs.eve)
      out.push({
        id: `eve-${date}`,
        at: tw(prevDay(date), prefs.eve),
        title: "Famigo",
        body: `明天有 ${n} 件事要處理`,
      });
    if (prefs.day)
      out.push({ id: `day-${date}`, at: tw(date, prefs.day), title: "Famigo", body: `今天有 ${n} 件事要處理` });
  }
  for (const t of open) {
    if (prefs.event && t.type === "event" && t.time)
      out.push({
        id: `ev-${t.id}`,
        at: tw(t.date!, t.time) - Number(prefs.event) * 60000,
        title: "Famigo",
        body: prefs.event === "60" ? "1 小時後有行程" : prefs.event + " 分鐘後有行程",
      });
  }
  return out
    .filter((r) => r.at > now)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    .slice(0, MAX);
}
