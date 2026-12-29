import { off, pending, settle } from "./autoSync";
import { beforeEach, it, expect, vi } from "vitest";
import { workspace, workspaceKeys } from "./workspace";
import {
  loadChildren,
  loadPreferences,
  savePreferences,
  loadAuto,
  writeWorkspace,
  importLegacy,
  legacyCount,
  loadTasks,
  saveTasks,
} from "./storage";
import { serializeTasks } from "./taskStore";
import { applyCloud } from "./taskSync";
import { rescheduleReminders } from "./notify";

const { files, fail, clear, schedule, permission } = vi.hoisted(() => ({
  files: new Map<string, string>(),
  fail: { write: false },
  clear: vi.fn(),
  schedule: vi.fn(),
  permission: vi.fn(),
}));
vi.mock("expo-file-system", () => ({
  Paths: { document: "/" },
  File: class {
    constructor(
      _dir: string,
      public name: string,
    ) {}
    get exists() {
      return files.has(this.name);
    }
    textSync() {
      return files.get(this.name);
    }
    create() {
      files.set(this.name, "");
    }
    writeSync(text: string) {
      if (fail.write) throw Error("full");
      files.set(this.name, text);
    }
    moveSync(dest: { name: string }, options?: { overwrite: boolean }) {
      if (!this.exists || (!options?.overwrite && files.has(dest.name))) throw Error();
      files.set(dest.name, files.get(this.name)!);
      files.delete(this.name);
      this.name = dest.name;
    }
  },
}));
vi.mock("expo-notifications", () => ({
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: permission,
  cancelAllScheduledNotificationsAsync: clear,
  scheduleNotificationAsync: schedule,
  SchedulableTriggerInputTypes: { DATE: "date" },
}));
const a = "00000000-0000-4000-8000-000000000001",
  b = "00000000-0000-4000-8000-000000000002";
const first = workspace("connected", a, a, true)!,
  second = workspace("connected", b, b, true)!;
const sample = applyCloud([], { title: "合成測試", date: "2099-01-01", owner: "", id: "test", done: false });
beforeEach(() => {
  files.clear();
  fail.write = false;
  vi.clearAllMocks();
});
it("啟動與帳號過期時鎖定；離線只能開啟本次已驗證的會員清單", () => {
  expect(workspace("guest", "", "", false)).toBeNull();
  expect(workspace("guest", a, a, true)).toBe("guest");
  expect(workspace("offline", a, a, true)).toBe(first);
  expect(workspace("offline", b, a, true)).toBeNull();
  expect(workspace("offline", a, "", true)).toBeNull();
  expect(workspace("connected", "../", "../", true)).toBeNull();
  for (const state of ["expired", "suspended"] as const) expect(workspace(state, a, a, true)).toBeNull();
});
it("切換帳號或登出，檔案與邀請碼及同意紀錄互不共用", () => {
  saveTasks(first, sample);
  expect(loadTasks(second)).toEqual([]);
  expect(loadTasks("guest")).toEqual([]);
  saveTasks(second, []);
  expect(loadTasks(first)).toEqual(sample);
  for (const k of ["file", "invite", "consent"] as const)
    expect(new Set([workspaceKeys(first)[k], workspaceKeys(second)[k], workspaceKeys("guest")[k]]).size).toBe(3);
});
it("舊資料需明確移入，不能重複歸入其他帳號", () => {
  files.set("famigo-tasks.json", serializeTasks(sample));
  expect(legacyCount()).toBe(1);
  expect(loadTasks(first)).toEqual([]);
  expect(() => importLegacy("guest")).toThrow();
  saveTasks(first, sample);
  expect(importLegacy(first)).toHaveLength(2);
  expect(loadTasks(first)).toHaveLength(2);
  expect(legacyCount()).toBe(0);
  expect(() => importLegacy(second)).toThrow();
  expect(loadTasks(second)).toEqual([]);
});
it("空間不足時保留原清單與舊版資料，損壞檔案不可當空清單覆蓋", () => {
  files.set("famigo-tasks.json", serializeTasks(sample));
  saveTasks(first, sample);
  fail.write = true;
  expect(() => importLegacy(first)).toThrow();
  expect(legacyCount()).toBe(1);
  expect(loadTasks(first)).toEqual(sample);
  files.set(workspaceKeys(second).file, "bad");
  expect(loadTasks(second)).toBeNull();
});
it("切換至空清單時清除舊提醒，不再要求通知授權", async () => {
  permission.mockResolvedValue({ granted: true });
  await rescheduleReminders(sample);
  expect(schedule).toHaveBeenCalledTimes(2);
  await rescheduleReminders([]);
  expect(clear).toHaveBeenCalledTimes(2);
  expect(permission).toHaveBeenCalledTimes(1);
});
it("先前帳號的授權若延遲完成，不可排入過期提醒", async () => {
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  permission.mockImplementationOnce(async () => {
    await wait;
    return { granted: true };
  });
  const old = rescheduleReminders(sample);
  await vi.waitFor(() => expect(permission).toHaveBeenCalledOnce());
  const next = rescheduleReminders([]);
  release();
  await Promise.all([old, next]);
  expect(schedule).not.toHaveBeenCalled();
  expect(clear).toHaveBeenCalledTimes(2);
});
const enabled = { enabled: true, links: [] };
it("自動上傳預設關閉，訪客與其他會員不沿用設定", () => {
  saveTasks(first, sample);
  expect(loadAuto(first)).toEqual(off);
  writeWorkspace(first, sample, enabled);
  writeWorkspace("guest", sample, enabled);
  expect(loadAuto("guest")).toEqual(off);
  expect(loadAuto(second)).toEqual(off);
  expect(pending(loadAuto(first), sample)).toEqual([]);
});
it("排除舊資料與下載，離線新增重讀後仍可上傳，完成後只更新原雲端項目", () => {
  writeWorkspace(first, [], enabled);
  saveTasks(first, sample, "download");
  const rows = [...sample, { ...sample[0], id: "new", title: "新項目" }];
  saveTasks(first, rows);
  const queue = pending(loadAuto(first), loadTasks(first)!);
  expect(queue.map((q) => q.key)).toEqual(["new"]);
  const ack = settle(loadAuto(first), queue[0], {
    title: "新項目",
    id: "remote",
    date: "2099-01-01",
    owner: "",
    done: false,
  });
  writeWorkspace(first, rows, ack);
  expect(pending(loadAuto(first), rows)).toEqual([]);
  const done = rows.map((t) => ({ ...t, done: true }));
  saveTasks(first, done);
  expect(pending(loadAuto(first), done)).toMatchObject([{ key: "new", remote: { id: "remote", done: false } }]);
  saveTasks(first, rows, "download");
  expect(loadAuto(first).links).toEqual([]);
});
it("衝突停止重試，改名及關閉設定會清除追蹤", () => {
  writeWorkspace(first, [], enabled);
  saveTasks(first, sample);
  const config = loadAuto(first);
  const conflict = settle(config, pending(config, sample)[0]);
  expect(pending(conflict, sample)).toEqual([]);
  saveTasks(first, [{ ...sample[0], title: "更新" }]);
  expect(loadAuto(first).links).toEqual([]);
  writeWorkspace(first, sample, off);
  expect(pending(loadAuto(first), sample)).toEqual([]);
});
it("移入舊版清單不會上傳", () => {
  files.set("famigo-tasks.json", serializeTasks(sample));
  writeWorkspace(first, [], enabled);
  importLegacy(first);
  expect(loadAuto(first)).toEqual(enabled);
});

it("all reminders off cancels schedules without requesting permission", async () => {
  await rescheduleReminders(sample, { eve: "", day: "", event: "" });
  expect(clear).toHaveBeenCalledOnce();
  expect(permission).not.toHaveBeenCalled();
  expect(schedule).not.toHaveBeenCalled();
});

it("提醒偏好依帳號隔離，設定損壞時暫停", () => {
  savePreferences(first, { eve: "", day: "06:30", event: "15" });
  expect(loadPreferences(first)?.day).toBe("06:30");
  expect(loadPreferences(second)?.day).toBe("07:30");
  expect(loadPreferences("guest")?.event).toBe("60");
  files.set("famigo-reminders-" + first + ".json", '{"day":"99:99"}');
  expect(loadPreferences(first)).toBeNull();
});

it("孩子檔案依會員隔離，寫入同步狀態後保留，刪除待辦清除標記", () => {
  const children = [{ id: "one", name: "測試甲", icon: "🐱", taskIds: [sample[0].id] }];
  saveTasks(first, sample, "local", children);
  expect(loadChildren(second)).toEqual([]);
  expect(loadChildren("guest")).toEqual([]);
  writeWorkspace(first, sample, off);
  expect(loadChildren(first)).toEqual(children);
  expect(JSON.stringify(loadTasks(first))).not.toContain("測試甲");
  saveTasks(first, []);
  expect(loadChildren(first)?.[0].taskIds).toEqual([]);
});
it("移除孩子檔案後保留原本的待辦，舊檔案可讀取", () => {
  files.set(workspaceKeys(first).file, serializeTasks(sample));
  expect(loadChildren(first)).toEqual([]);
  saveTasks(first, sample, "local", [{ id: "two", name: "測試乙", icon: "🐻", taskIds: [sample[0].id] }]);
  saveTasks(first, sample, "local", []);
  expect(loadTasks(first)).toEqual(sample);
  expect(loadChildren(first)).toEqual([]);
});
it("損壞的孩子檔案不被同步寫入覆蓋", () => {
  const raw = JSON.stringify({ v: 1, tasks: sample, children: [null] });
  files.set(workspaceKeys(first).file, raw);
  expect(loadChildren(first)).toBeNull();
  expect(() => writeWorkspace(first, sample, off)).toThrow();
  expect(files.get(workspaceKeys(first).file)).toBe(raw);
});
