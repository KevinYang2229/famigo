import { manualEvent, addFromDrafts, toggleTask } from "./taskStore";
import { planReminders } from "./reminders";
import { expect, it } from "vitest";
import { monthWeeks, shiftDay, shiftMonth, byDate } from "./calendar";
import { homeSummary } from "./homeSummary";
import type { Task } from "@famigo/core/src/review";

it("台北日曆換月、跨年與閏年月底", () => {
  expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  expect(shiftMonth("2027-01-31", -1)).toBe("2026-12-31");
  expect(shiftMonth("2028-03-31", -1)).toBe("2028-02-29");
  expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-28");
});
it("週日為起點，含四週和六週的月份", () => {
  const feb = monthWeeks("2026-02-01");
  expect(feb).toHaveLength(4);
  expect(feb[3]?.[6]).toBe("2026-02-28");
  const may = monthWeeks("2026-05-15");
  expect(may).toHaveLength(6);
  expect(may[0]?.[5]).toBe("2026-05-01");
  expect(may.flat().filter(Boolean)).toHaveLength(31);
});
it("選日清單先列未完成和有時間項目，略過無日期且不改動來源", () => {
  const date = "2026-12-31";
  const rows = [
    { date, done: true, time: "07:00" },
    { date, done: false, time: null },
    { date, done: false, time: "09:00" },
    { date: "", done: false },
    { date: null, done: false },
  ];
  const result = byDate(rows);
  expect(result.size).toBe(1);
  expect(result.get(date)).toEqual([rows[2], rows[1], rows[0]]);
  expect(rows[0]?.done).toBe(true);
  expect(byDate([]).size).toBe(0);
});
it("七日內繳費包含今天，分開計算未知金額並排除已結清、過期與第八天", () => {
  const tasks = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-06", "2027-01-07", "2027-01-01"].map((date, i) => ({
    date,
    done: i === 5,
    type: "payment",
    amountMinor: i === 2 ? null : 25000,
  })) as Task[];
  const summary = homeSummary(tasks, "2026-12-31");
  expect(summary.next).toEqual([tasks[2]]);
  expect(summary.payments).toHaveLength(3);
  expect(summary.knownAmount).toBe(50000);
  expect(summary.unknownAmounts).toBe(1);
});

it("月曆新增行程後首頁顯示最早時段，完成後取消該行程的提醒", () => {
  const date = "2027-01-01";
  const event = (title: string, time: string) => manualEvent({ title, date, time, location: " 校門口 " });
  const tasks = addFromDrafts([], [event("下午活動", "14:30"), event("集合", "9:00")]);
  const first = homeSummary(tasks, date).firstToday!;
  expect(first).toMatchObject({ title: "集合", time: "09:00", location: "校門口" });
  const now = Date.parse("2026-12-31T07:00:00+08:00");
  expect(planReminders(tasks, now).some((r) => r.id === "ev-" + first.id)).toBe(true);
  const done = toggleTask(tasks, first.id);
  expect(planReminders(done, now).some((r) => r.id === "ev-" + first.id)).toBe(false);
  expect(homeSummary(done, date).firstToday?.title).toBe("下午活動");
});
