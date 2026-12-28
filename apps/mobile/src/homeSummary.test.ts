import { expect, it } from "vitest";
import { homeSummary } from "./homeSummary";
import type { Task } from "@famigo/core/src/review";
const date = "2026-12-31";
const task = (id: string, date: string | null, done = false) => ({ id, date, done }) as Task;
it("首頁排除已完成，今天優先並限制四筆", () => {
  const rows = [
    task("later", "2027-02-01"),
    task("soon", "2027-01-01"),
    task("none", null),
    task("late", "2026-12-01"),
    task("today", date),
    task("done", date, true),
  ];
  const result = homeSummary(rows, date);
  expect(result).toMatchObject({ pending: 5, late: 1, today: 1 });
  expect(result.preview.map((t) => t.id)).toEqual(["today", "late", "soon", "later"]);
});
it("保留無日期待辦，全部完成時顯示空摘要", () => {
  expect(homeSummary([task("none", null)], date).preview).toHaveLength(1);
  expect(homeSummary([task("done", date, true)], date).preview).toEqual([]);
});
