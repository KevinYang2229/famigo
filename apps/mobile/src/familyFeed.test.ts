import { expect, it } from "vitest";
import { familyChoices, familyFeed } from "./familyFeed";
import type { CloudTask } from "./taskSync";
const today = "2026-12-31";
const task: CloudTask = {
  id: "a",
  title: "家庭活動",
  owner: "甲",
  date: today,
  done: false,
  assignment: { revision: "r1", mine: true, state: "pending" },
};
const feed = (rows: CloudTask[], read = new Set<string>(), family = "a", day = today) =>
  familyFeed(family, rows, day, read);

it("combines due and assignment alerts and prioritizes replies", () => {
  const data = feed([{ ...task, id: "b", assignment: null, date: "2026-12-29" }, task]);
  expect(data.notices.map((n) => n.reason)).toEqual(["待我回覆 · 今天到期", "已逾期"]);
  expect(data.unread).toBe(2);
});
it("keeps read state separate by family, assignment revision and due day", () => {
  const read = new Set([feed([task]).notices[0].key]);
  expect(feed([task], read).unread).toBe(0);
  expect(feed([task], read, "b").unread).toBe(1);
  expect(feed([task], read, "a", "2027-01-01").unread).toBe(1);
  expect(feed([{ ...task, assignment: { ...task.assignment!, revision: "r2" } }], read).unread).toBe(1);
});
it("includes only my pending replies without dates, and keeps completed events on the calendar", () => {
  const undated = { ...task, date: "" };
  const done = { ...task, id: "done", done: true };
  const data = feed([undated, done, { ...undated, id: "other", assignment: { ...task.assignment!, mine: false } }]);
  expect(data.notices.map((n) => n.row.id)).toEqual(["a"]);
  expect(data.dates.get(today)).toEqual([done]);
  expect(data.dates.has("")).toBe(false);
});
it("includes tomorrow across years and excludes later dates after reply", () => {
  const row = { ...task, assignment: { ...task.assignment!, state: "accepted" as const } };
  expect(
    feed([
      { ...row, date: "2027-01-01" },
      { ...row, id: "later", date: "2027-01-02" },
    ]).notices.map((n) => n.reason),
  ).toEqual(["明天到期"]);
});
it("only lists owned and joined families, never other members as households", () => {
  expect(
    familyChoices("me", { members: ["member"], joined: [{ id: "family", nickname: "甲" }] }).map((f) => f.id),
  ).toEqual(["me", "family"]);
});

it("counts open family work, including undated pending assignments, across New Year", () => {
  const data = feed([
    task,
    { ...task, id: "2", done: true },
    { ...task, id: "3", date: "2027-01-01", assignment: null },
    { ...task, id: "4", date: "2026-12-30", assignment: null },
    { ...task, id: "5", date: "" },
  ]);
  expect(data.summary).toEqual({ today: 1, tomorrow: 1, late: 1, pending: 2 });
});
