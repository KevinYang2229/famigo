/**
 * D-14 自用版：本機清單存在手機，會員另可逐筆同步。這裡是純函式，方便測試；讀寫檔案在 storage.ts。
 */
import { toTask, type Draft, type Task } from "@famigo/core/src/review";

const VERSION = 1;

// Compare the fields that would actually be saved, without persisting private evidence.
function identity(t: Task) {
  return JSON.stringify([t.type, t.title.trim(), t.date, t.time, t.amountMinor, t.entries,
    t.location, t.availableFrom, t.hoursNote, t.waitingNewDate]);
}

export function reviewNotice(tasks: Task[], drafts: Draft[]) {
  const seen = new Set(tasks.map(identity));
  return drafts.map((draft) => {
    const key = identity(toTask(draft, "preview"));
    if (seen.has(key)) return {
      ...draft, include: false,
      hints: [...draft.hints, { tone: "review" as const, text: "已有相同事項，已取消勾選。如需另建一筆，請手動勾選。" }],
    };
    if (draft.include) seen.add(key);
    return draft;
  });
}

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

/** 日期：空白＝清除（null）；格式不對回傳 undefined（維持原值）。 */
export function normDate(v: string): string | null | undefined {
  const t = v.trim();
  if (!t) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return undefined;
  const date = new Date(t + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === t ? t : undefined;
}
/** 時間：空白＝清除；「9:05」補成「09:05」；格式不對回傳 undefined。 */
export function normTime(v: string): string | null | undefined {
  const t = v.trim();
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : undefined;
}

/** 確認畫面裡修改日期／時間：空白＝清除；格式不對就維持原值。 */
export function updateDraft(d: Draft, patch: { date?: string; time?: string; title?: string; include?: boolean }): Draft {
  const next = { ...d };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.include !== undefined) next.include = patch.include;
  if (patch.date !== undefined) {
    const v = normDate(patch.date);
    if (v !== undefined) next.date = v;
  }
  if (patch.time !== undefined) {
    const v = normTime(patch.time);
    if (v !== undefined) next.time = v;
  }
  return next;
}

/** 修改已建立的待辦；空白標題保留原標題；填了日期就不再是「等待新日期」。 */
export function editTask(tasks: Task[], id: string, patch: { title?: string; date?: string; time?: string; location?: string }): Task[] {
  return tasks.map((t) => {
    if (t.id !== id) return t;
    const next = { ...t };
    if (patch.title !== undefined && patch.title.trim()) next.title = patch.title.trim();
    if (patch.date !== undefined) {
      const v = normDate(patch.date);
      if (v !== undefined) next.date = v;
    }
    if (patch.time !== undefined) {
      const v = normTime(patch.time);
      if (v !== undefined) next.time = v;
    }
    if (patch.location !== undefined) next.location = patch.location.trim() || null;
    if (next.date) next.waitingNewDate = false;
    return next;
  });
}

export function manualEvent(patch: {title:string; date:string; time:string; location:string}): Draft {
  return {
    key: "manual", type: "event", include: true, title: patch.title.trim(),
    date: normDate(patch.date) ?? null, time: normTime(patch.time) ?? null,
    location: patch.location.trim() || null, amountMinor: null, entries: [],
    evidence: "", hints: [], waitingNewDate: false, availableFrom: null, hoursNote: null,
  };
}
