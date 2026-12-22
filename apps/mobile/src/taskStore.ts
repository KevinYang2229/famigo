/**
 * D-14 自用版：待辦只存在這支手機（App 私有空間），不上傳。這裡是純函式，方便測試；讀寫檔案在 storage.ts。
 */
import { toTask, type Draft, type Task } from "@famigo/core/src/review";

const VERSION = 1;

/** 把家長保留的候選事項變成待辦；id 用時間＋序號，重新開 App 也不會重複。 */
export function addFromDrafts(tasks: Task[], drafts: Draft[], now = Date.now()): Task[] {
  const kept = drafts.filter((d) => d.include);
  const base = `${now.toString(36)}-${tasks.length}`;
  return [...tasks, ...kept.map((d, i) => toTask(d, `${base}-${i}`))];
}

export const toggleTask = (tasks: Task[], id: string) => tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
export const removeTask = (tasks: Task[], id: string) => tasks.filter((t) => t.id !== id);

export const serializeTasks = (tasks: Task[]) => JSON.stringify({ v: VERSION, tasks });

const isTask = (x: unknown): x is Task => {
  const t = x as Task;
  return (
    !!t &&
    typeof t.id === "string" &&
    typeof t.title === "string" &&
    ["payment", "event", "checklist"].includes(t.type) &&
    (t.date === null || /^\d{4}-\d{2}-\d{2}$/.test(t.date)) &&
    Array.isArray(t.entries) &&
    typeof t.done === "boolean"
  );
};

/** 讀回存檔；格式不對或版本不符就當作沒有，壞掉的單筆直接略過，不讓 App 閃退。 */
export function parseTasks(raw: string | null): Task[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as { v?: number; tasks?: unknown[] };
    if (data.v !== VERSION || !Array.isArray(data.tasks)) return [];
    return data.tasks.filter(isTask);
  } catch {
    return [];
  }
}

/** 確認畫面裡修改日期／時間：空白＝清除；格式不對就維持原值。 */
export function updateDraft(d: Draft, patch: { date?: string; time?: string; title?: string; include?: boolean }): Draft {
  const next = { ...d };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.include !== undefined) next.include = patch.include;
  if (patch.date !== undefined) {
    const v = patch.date.trim();
    if (!v) next.date = null;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))) next.date = v;
  }
  if (patch.time !== undefined) {
    const v = patch.time.trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(v);
    if (!v) next.time = null;
    else if (m && Number(m[1]) < 24 && Number(m[2]) < 60) next.time = `${m[1]!.padStart(2, "0")}:${m[2]}`;
  }
  return next;
}
