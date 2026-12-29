type Dated = { date: string | null; done: boolean; time?: string | null };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const midnight = (date: string) => new Date(date + "T00:00:00Z");

export function shiftDay(day: string, offset: number) {
  const date = midnight(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return iso(date);
}

export function shiftMonth(day: string, offset: number) {
  const date = midnight(day);
  const original = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  date.setUTCDate(Math.min(original, date.getUTCDate()));
  return iso(date);
}

export function monthWeeks(day: string) {
  const first = day.slice(0, 7) + "-01";
  const leading = midnight(first).getUTCDay();
  const length = midnight(shiftDay(shiftMonth(first, 1), -1)).getUTCDate();
  return Array.from({ length: Math.ceil((leading + length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, col) => {
      const offset = week * 7 + col - leading;
      return offset >= 0 && offset < length ? shiftDay(first, offset) : null;
    }),
  );
}

export function byDate<T extends Dated>(rows: T[]) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.date) continue;
    const bucket = result.get(row.date) ?? [];
    bucket.push(row);
    result.set(row.date, bucket);
  }
  for (const bucket of result.values())
    bucket.sort((a, b) => Number(a.done) - Number(b.done) || (a.time || "24:00").localeCompare(b.time || "24:00"));
  return result;
}
