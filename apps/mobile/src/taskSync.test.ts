import { describe, it, expect, vi } from "vitest";
import { applyCloud, compareTasks, syncRequest, uploadFields } from "./taskSync";
import { parseTasks, serializeTasks } from "./taskStore";
import type { Task } from "@famigo/core/src/review";

const base = "https://example.invalid";
const cloud = { id: "remote", owner: "", title: "合成測試", date: "2026-12-29", done: true };
const local: Task = {
  id: "local",
  date: cloud.date,
  title: cloud.title,
  done: false,
  type: "payment",
  time: "18:30",
  amountMinor: 3500,
  entries: ["紙本"],
  location: "測試地點",
  availableFrom: null,
  hoursNote: null,
  waitingNewDate: false,
};
const signal = new AbortController().signal;
describe("手機待辦與個人空間", () => {
  it("新增只傳必要欄位，完成後不重複上傳", async () => {
    const [d] = compareTasks([local], []);
    const row = { ...cloud, done: false };
    const request = vi.fn().mockResolvedValue(Response.json({ uid: "member", row }));
    const saved = await syncRequest(base, "member", "demo", signal, d, request);
    expect(request.mock.calls[0][0]).toBe(base + "/api/tasks");
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      uid: "member",
      title: local.title,
      date: local.date,
      done: false,
    });
    expect(compareTasks([local], saved)).toEqual([]);
  });
  it("完成衝突由使用者選擇，採用雲端狀態保留手機欄位及提醒時間", () => {
    const [d] = compareTasks([local], [cloud]);
    expect(uploadFields("member", d)).toEqual({ uid: "member", id: cloud.id, previous: true, done: false });
    const next = applyCloud([local], cloud);
    expect(parseTasks(serializeTasks(next))).toEqual([{ ...local, done: true }]);
    expect(local.done).toBe(false);
    expect(compareTasks(next, [cloud])).toEqual([]);
  });
  it("未定日期可下載，重複下載不新增，已指派資料不合併", () => {
    const noDate = { ...cloud, date: "" };
    const saved = applyCloud([], noDate);
    expect(saved[0]).toMatchObject({ date: null, type: "checklist", done: true });
    expect(applyCloud(saved, noDate)).toEqual(saved);
    expect(compareTasks([], [{ ...cloud, owner: "demo" }])).toEqual([]);
    expect(compareTasks([local], [noDate])).toHaveLength(2);
  });
  it("重複標題與日期有歧義時不上傳或覆寫", () => {
    const twins = [local, { ...local, id: "second" }];
    const [d] = compareTasks(twins, [cloud]);
    expect(d.duplicate).toBe(true);
    expect(() => uploadFields("member", d)).toThrow();
    expect(applyCloud(twins, cloud)).toBe(twins);
  });
  it("拒絕跨帳號、衝突及異常回覆，不自動重送", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ uid: "other", rows: [cloud] }))
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(syncRequest(base, "member", "demo", signal, undefined, request)).rejects.toThrow(/核對/);
    expect(request.mock.calls[0][1].body).toBeUndefined();
    await expect(syncRequest(base, "member", "demo", signal, compareTasks([local], [])[0], request)).rejects.toThrow(
      /重新比對/,
    );
    await expect(syncRequest(base, "member", "demo", signal, undefined, request)).rejects.toThrow(/會員/);
    expect(request).toHaveBeenCalledTimes(3);
  });
});
