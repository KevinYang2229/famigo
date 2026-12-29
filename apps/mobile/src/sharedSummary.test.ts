import { expect, it } from "vitest";
import { allTasks, sharedSummary, type Filters } from "./sharedSummary";
const today = "2026-12-31";
const row = (id: string, date: string, owner: string, done = false) => ({ id, title: id, date, owner, done });
const rows = [
  row("a", "2026-12-30", "甲"),
  row("b", "2026-12-29", "乙", true),
  row("c", today, "甲"),
  row("d", "", ""),
  row("e", "2027-01-01", "甲", true),
  row("f", today, "乙", true),
];
const select = (f: Partial<Filters>) => sharedSummary(rows, today, { ...allTasks, ...f }).visible.map((t) => t.id);
it("完成率與逾期數以載入清單為準，不受負責人篩選影響", () => {
  const result = sharedSummary(rows, today, { ...allTasks, owner: "甲" });
  expect(result).toMatchObject({ total: 6, open: 3, completed: 3, late: 1, percent: 50 });
  expect(result.owners.get("甲")).toBe(3);
  expect(result.owners.get("")).toBe(1);
});
it("完成與無日期不算逾期，跨年能判斷未來日期", () => {
  expect(select({ due: "late" })).toEqual(["a"]);
  expect(select({ due: "future" })).toEqual(["e"]);
  expect(select({ due: "none" })).toEqual(["d"]);
  expect(select({ due: "today" })).toEqual(["c", "f"]);
});
it("多條件交集保留順序，區分未指派與不限", () => {
  expect(select({ owner: "甲", status: "open" })).toEqual(["a", "c"]);
  expect(select({ owner: "乙", status: "done", due: "today" })).toEqual(["f"]);
  expect(select({ owner: "" })).toEqual(["d"]);
  expect(select({ owner: "已移除" })).toEqual([]);
  expect(select({})).toHaveLength(6);
});
it("勾選後即時重算，空清單不除以零", () => {
  expect(sharedSummary([], today, allTasks)).toMatchObject({ total: 0, percent: 0, late: 0 });
  expect(sharedSummary([{ ...rows[0], done: true }], today, allTasks)).toMatchObject({ percent: 100, late: 0 });
});
it("待我回覆與已拒絕都不列入完成事項或舊文字標記", () => {
  const assignment = { revision: "test", mine: true, state: "pending" as const };
  const tasks = [
    rows[0]!,
    { ...rows[1]!, assignment },
    { ...rows[2]!, assignment },
    { ...rows[3]!, assignment: { ...assignment, mine: false } },
    { ...rows[4]!, assignment: { ...assignment, state: "declined" as const }, done: false },
  ];
  expect(sharedSummary(tasks, today, { ...allTasks, status: "pending" }).visible.map((t) => t.id)).toEqual(["c"]);
  expect(sharedSummary(tasks, today, { ...allTasks, status: "declined" }).visible.map((t) => t.id)).toEqual(["e"]);
});
