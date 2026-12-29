import { shiftDay, shiftMonth } from "./calendar";
import { manualEvent, normDate, reviewNotice } from "./taskStore";
import type { Task } from "@famigo/core/src/review";

export const frequencies = ["不重複", "每天", "每週", "每月"] as const;
export type Frequency = (typeof frequencies)[number];

export function repeatDates(value: string, frequency: Frequency, count: number) {
  const start = normDate(value);
  if (start === undefined) return [];
  if (frequency === "不重複") return [start];
  if (!start || !Number.isInteger(count) || count < 2 || count > 12) return [];
  const dates = Array.from({ length: count }, (_, index) =>
    frequency === "每月" ? shiftMonth(start, index) : shiftDay(start, index * (frequency === "每週" ? 7 : 1)),
  );
  return dates.every((d) => normDate(d)) ? dates : [];
}

export function eventBatch(
  tasks: Task[],
  patch: Parameters<typeof manualEvent>[0],
  frequency: Frequency,
  count: number,
) {
  const drafts = repeatDates(patch.date, frequency, count).map((date) => manualEvent({ ...patch, date: date ?? "" }));
  return frequency === "不重複" ? drafts : reviewNotice(tasks, drafts).filter((d) => d.include);
}
