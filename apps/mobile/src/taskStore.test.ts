import { describe, expect, it } from "vitest";
import type { Draft } from "@famigo/core/src/review";
import { addFromDrafts, editTask, parseTasks, removeTask, serializeTasks, toggleTask, updateDraft } from "./taskStore";

const draft = (over: Partial<Draft> = {}): Draft => ({
  key: "0",
  include: true,
  type: "event",
  title: "接小孩下課",
  evidence: "今天下午4:30接小孩",
  date: "2026-12-22",
  time: "16:30",
  amountMinor: null,
  entries: [],
  hints: [],
  waitingNewDate: false,
  location: null,
  availableFrom: null,
  hoursNote: null,
  ...over,
});

describe("taskStore (D-14 自用版：待辦存在手機)", () => {
  it("adds only the drafts the parent kept, with ids that do not repeat across launches", () => {
    const first = addFromDrafts([], [draft(), draft({ key: "1", include: false, title: "不要的" })], 1000);
    expect(first.map((t) => t.title)).toEqual(["接小孩下課"]);
    const second = addFromDrafts(first, [draft({ title: "家長會" })], 1000);
    expect(second).toHaveLength(2);
    expect(new Set(second.map((t) => t.id)).size).toBe(2);
  });

  it("toggles done and removes by id without touching others", () => {
    const ts = addFromDrafts([], [draft(), draft({ key: "1", title: "繳費" })], 5);
    const toggled = toggleTask(ts, ts[0]!.id);
    expect(toggled[0]!.done).toBe(true);
    expect(toggled[1]!.done).toBe(false);
    expect(removeTask(toggled, ts[0]!.id).map((t) => t.title)).toEqual(["繳費"]);
  });

  it("round-trips through storage and drops broken entries instead of crashing", () => {
    const ts = addFromDrafts([], [draft()], 7);
    expect(parseTasks(serializeTasks(ts))).toEqual(ts);
    expect(parseTasks("not json")).toEqual([]);
    expect(parseTasks(JSON.stringify({ v: 1, tasks: [{ id: 1 }, ts[0]] }))).toEqual(ts);
    expect(parseTasks(JSON.stringify({ v: 99, tasks: ts }))).toEqual([]);
  });

  it("lets the parent fix a date or time while reviewing, and rejects malformed values", () => {
    const d = draft();
    expect(updateDraft(d, { date: "2026-12-23" }).date).toBe("2026-12-23");
    expect(updateDraft(d, { date: "" }).date).toBeNull();
    expect(updateDraft(d, { date: "12/23" }).date).toBe("2026-12-22");
    expect(updateDraft(d, { time: "9:05" }).time).toBe("09:05");
    expect(updateDraft(d, { time: "25:00" }).time).toBe("16:30");
  });
});

describe("editTask (待辦可修改)", () => {
  const ts = addFromDrafts([], [draft({ waitingNewDate: true, date: null })], 9);
  const id = ts[0]!.id;
  it("updates title, date, time and place; a new date ends 'waiting for a new date'", () => {
    const [t] = editTask(ts, id, { title: " 家長會 ", date: "2026-12-30", time: "9:00", location: "示範國小" });
    expect(t).toMatchObject({ title: "家長會", date: "2026-12-30", time: "09:00", location: "示範國小", waitingNewDate: false });
  });
  it("keeps old values for malformed input and an empty title", () => {
    const [t] = editTask(ts, id, { title: "  ", date: "明天", time: "99:99", location: " " });
    expect(t).toMatchObject({ title: "接小孩下課", date: null, time: "16:30", location: null, waitingNewDate: true });
  });
});
