import { it, expect } from "vitest";
import { eventBatch, repeatDates } from "./repeat";
import { addFromDrafts, toggleTask } from "./taskStore";

it("uses the original day after short months", () => {
  expect(repeatDates("2028-01-31", "每月", 3)).toEqual(["2028-01-31", "2028-02-29", "2028-03-31"]);
  expect(repeatDates("2027-01-31", "每月", 2)[1]).toBe("2027-02-28");
});
it("handles weekly and daily rollover", () => {
  expect(repeatDates("2026-12-31", "每天", 2)[1]).toBe("2027-01-01");
  expect(repeatDates("2026-12-31", "每週", 2)[1]).toBe("2027-01-07");
});
it("permits undated single events and requires valid bounded series", () => {
  expect(repeatDates("", "不重複", 4)).toEqual([null]);
  for (const date of ["", "2026-02-29", "9999-12-31"]) expect(repeatDates(date, "每天", 3)).toEqual([]);
  for (const n of [1, 2.5, 13]) expect(repeatDates("2027-01-01", "每週", n)).toEqual([]);
});
it("skips duplicates and allows completing one occurrence independently", () => {
  const patch = { title: "散步", date: "2027-01-01", time: "9:00", location: "公園" };
  const tasks = addFromDrafts([], eventBatch([], patch, "每天", 2));
  expect(eventBatch(tasks, patch, "每天", 3).map((d) => d.date)).toEqual(["2027-01-03"]);
  expect(toggleTask(tasks, tasks[0].id).map((t) => t.done)).toEqual([true, false]);
});
