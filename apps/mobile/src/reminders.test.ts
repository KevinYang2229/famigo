import { describe, expect, it } from "vitest";
import type { Task } from "@famigo/core/src/review";
import { planReminders } from "./reminders";

const task = (over: Partial<Task>): Task => ({
  id: Math.random().toString(36),
  title: "王小明校外教學費",
  type: "payment",
  date: null,
  time: null,
  amountMinor: 320000,
  entries: [],
  waitingNewDate: false,
  location: null,
  availableFrom: null,
  hoursNote: null,
  done: false,
  ...over,
});
const at = (s: string) => Date.parse(s);
const NOW = at("2026-12-22T10:00:00+08:00");

describe("planReminders (D-15 本機提醒)", () => {
  it("reminds the evening before and the morning of, counting tasks per day", () => {
    const r = planReminders([task({ date: "2026-12-24" }), task({ date: "2026-12-24", type: "checklist", amountMinor: null })], NOW);
    expect(r).toEqual([
      { id: "eve-2026-12-24", at: at("2026-12-23T20:00:00+08:00"), title: "Famigo", body: "明天有 2 件事要處理" },
      { id: "day-2026-12-24", at: at("2026-12-24T07:30:00+08:00"), title: "Famigo", body: "今天有 2 件事要處理" },
    ]);
  });

  it("adds a one-hour heads-up for timed events", () => {
    const r = planReminders([task({ type: "event", date: "2026-12-25", time: "16:30", amountMinor: null })], NOW);
    expect(r.map((x) => x.id)).toEqual(["eve-2026-12-25", "day-2026-12-25", expect.stringMatching(/^ev-/)]);
    expect(r[2]).toMatchObject({ at: at("2026-12-25T15:30:00+08:00"), body: "1 小時後有行程" });
  });

  it("skips done, undated and past reminders", () => {
    const r = planReminders(
      [task({ date: "2026-12-24", done: true }), task({ date: null }), task({ date: "2026-12-22" }), task({ date: "2026-12-23" })],
      NOW,
    );
    // 今天 07:30 已過；今天這件只剩下（沒有）——明天這件有今晚 20:00 和明早 07:30
    expect(r.map((x) => x.id)).toEqual(["eve-2026-12-23", "day-2026-12-23"]);
  });

  it("never puts titles, names or amounts on the lock screen", () => {
    const r = planReminders([task({ date: "2026-12-30", type: "event", time: "09:00" })], NOW);
    expect(JSON.stringify(r)).not.toMatch(/王小明|3,?200|校外/);
  });

  it("keeps within the iOS limit of pending notifications, nearest first", () => {
    const many = Array.from({ length: 80 }, (_, i) => task({ date: `2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, "0")}` }));
    const r = planReminders(many, NOW);
    expect(r.length).toBe(60);
    expect(r[0]!.at).toBeLessThan(r[59]!.at);
  });
});

it("applies custom Taiwan times and event lead time without revealing titles",()=>{
 const result=planReminders([task({date:"2026-12-25",time:"09:00",type:"event"})],NOW,{eve:"18:00",day:"06:30",event:"15"});
 expect(result.map(r=>r.at)).toEqual(["2026-12-24T18:00","2026-12-25T06:30","2026-12-25T08:45"].map(t=>at(t+":00+08:00")));
 expect(result[2].body).toBe("15 分鐘後有行程");
});
