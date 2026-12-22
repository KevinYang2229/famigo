import type { ExtractedItem, ExtractionResult } from "@famigo/contracts";
import { waitingForNewDate } from "@famigo/core/postponed";

export type ItemType = ExtractedItem["type"];
type Warning = ExtractionResult["warnings"][number];

export interface Hint {
  /** review：需要家長確認；info：只是說明 */
  tone: "review" | "info";
  text: string;
}

export interface Draft {
  key: string;
  include: boolean;
  type: ItemType;
  title: string;
  evidence: string;
  date: string | null;
  time: string | null;
  amountMinor: number | null;
  entries: string[];
  hints: Hint[];
  /** D-8：已延期、新日期還沒公布 */
  waitingNewDate: boolean;
  /** D-6：地點（家長可改）、從何時起可辦理、營業時段 */
  location: string | null;
  availableFrom: string | null;
  hoursNote: string | null;
}

export interface Task {
  id: string;
  title: string;
  type: ItemType;
  date: string | null;
  time: string | null;
  amountMinor: number | null;
  entries: string[];
  /** D-8：已延期、新日期還沒公布（家長填了日期就不算） */
  waitingNewDate: boolean;
  location: string | null;
  availableFrom: string | null;
  hoursNote: string | null;
  done: boolean;
}

const squash = (s: string) => s.replace(/[\s。，、]/g, "");
const related = (item: ExtractedItem, w: Warning) => {
  if (!w.evidence) return false;
  const a = squash(item.evidence);
  const b = squash(w.evidence);
  return a.includes(b) || b.includes(a);
};

const itemDate = (i: ExtractedItem): string | null =>
  i.type === "event" ? (i.allDayDate ?? i.startAt?.slice(0, 10) ?? null) : i.dueDate;
const itemTime = (i: ExtractedItem): string | null => (i.type === "event" && i.startAt ? i.startAt.slice(11, 16) : null);

/** 把 AI 的警告轉成給家長看的白話提示；同一句不重複。 */
export function hintsFor(item: ExtractedItem, warnings: Warning[]): Hint[] {
  const out: Hint[] = [];
  const add = (h: Hint) => {
    if (!out.some((x) => x.text === h.text)) out.push(h);
  };
  const date = itemDate(item);
  const waiting = !date && waitingForNewDate(item.evidence) !== null;
  if (waiting) add({ tone: "review", text: "已經延期，新日期還沒公布；收到新通知再填上" });
  for (const w of warnings.filter((w) => related(item, w))) {
    if (w.code === "MISSING_YEAR")
      add({ tone: "review", text: date ? "原文沒寫年份，先填了最近的日期，請確認年份" : "原文沒寫年份，請自己填上日期" });
    if (w.code === "ROC_YEAR_CONVERTED") add({ tone: "info", text: "原文是民國年，已換成西元" });
    if (w.code === "AMBIGUOUS_DATE" && !waiting) add({ tone: "review", text: "期限可能會變動（例如遇假日順延），請確認" });
    if (w.code === "WEEKDAY_MISMATCH") add({ tone: "review", text: "日期和星期對不上，請確認哪個才對" });
    if (w.code === "RELATIVE_DATE" && date) {
      // 引用原文實際的說法（今天／明天…），避免一律寫「明天」讓家長困惑
      const word = w.evidence && w.evidence.length <= 4 ? w.evidence : null;
      add({ tone: "review", text: word ? `原文寫「${word}」，已依收到通知的日期換算，請確認日期` : "原文用「今天、明天」這類說法，已依收到通知的日期換算，請確認日期" });
    }
    if (w.code === "LOW_QUALITY_INPUT") add({ tone: "review", text: "原文有看不清楚的字，請對照通知確認" });
    if (w.code === "UNGROUNDED_VALUE") add({ tone: "review", text: "有些內容在原文找不到，已經留空" });
  }
  if (!date && !waiting && !out.some((h) => h.text.startsWith("原文沒寫年份"))) add({ tone: "review", text: "原文沒有明確日期，需要的話請自己填" });
  if (item.type === "payment" && item.amountMinor == null) add({ tone: "review", text: "原文沒有明確金額，需要的話請自己填" });
  if (item.needsReview && !out.some((h) => h.tone === "review")) add({ tone: "review", text: "請對照原文確認" });
  return out;
}

export function draftsFrom(result: ExtractionResult): Draft[] {
  return result.items.map((item, i) => ({
    key: `${i}`,
    include: true,
    type: item.type,
    title: item.title,
    evidence: item.evidence,
    date: itemDate(item),
    time: itemTime(item),
    amountMinor: item.type === "payment" ? item.amountMinor : null,
    entries: item.type === "checklist" ? item.entries : [],
    hints: hintsFor(item, result.warnings),
    waitingNewDate: !itemDate(item) && waitingForNewDate(item.evidence) !== null,
    location: item.location ?? null,
    availableFrom: item.availableFrom ?? null,
    // 活動已有開始時間時，hoursNote 多半只是活動時段（例如停水 9–16 時），不是營業時間，不重複顯示
    hoursNote: item.type === "event" && itemTime(item) ? null : (item.hoursNote ?? null),
  }));
}

let seq = 0;
export function toTask(d: Draft): Task {
  seq += 1;
  return {
    id: `t${seq}`,
    title: d.title.trim() || "未命名事項",
    type: d.type,
    date: d.date || null, // 不明日期保持空白，不預設為今天（docs/03 F08）
    time: d.time,
    amountMinor: d.amountMinor,
    entries: d.entries,
    waitingNewDate: d.waitingNewDate && !d.date,
    location: d.location?.trim() || null,
    availableFrom: d.availableFrom,
    hoursNote: d.hoursNote,
    done: false,
  };
}

export interface Range {
  index: number;
  start: number;
  end: number;
}

/** 找出每段原文依據在通知中的位置，用來畫螢光筆。 */
export function evidenceRanges(text: string, evidences: string[]): Range[] {
  const out: Range[] = [];
  evidences.forEach((ev, index) => {
    for (const candidate of [ev, ev.replace(/[。，]$/, "")]) {
      // 模型常把原文的換行寫成空白：空白處允許對應任何（或沒有）空白、換行
      const pattern = candidate
        .trim()
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("\\s*");
      const m = pattern ? new RegExp(pattern).exec(text) : null;
      if (m) {
        out.push({ index, start: m.index, end: m.index + m[0].length });
        return;
      }
    }
  });
  return out.sort((a, b) => a.start - b.start);
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

export function groupTasks(tasks: Task[], today: string) {
  const dated = tasks.filter((t) => t.date).sort((a, b) => a.date!.localeCompare(b.date!));
  return {
    overdue: dated.filter((t) => dayDiff(t.date!, today) < 0),
    soon: dated.filter((t) => dayDiff(t.date!, today) >= 0 && dayDiff(t.date!, today) <= 7),
    later: dated.filter((t) => dayDiff(t.date!, today) > 7),
    waiting: tasks.filter((t) => !t.date && t.waitingNewDate),
    undated: tasks.filter((t) => !t.date && !t.waitingNewDate),
  };
}

const WD = ["日", "一", "二", "三", "四", "五", "六"];
export function formatDate(iso: string, today?: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const wd = WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const sameYear = today ? today.slice(0, 4) === iso.slice(0, 4) : false;
  return `${sameYear ? "" : `${y}/`}${m}/${d}（${wd}）`;
}

export const TYPE_LABEL: Record<ItemType, string> = { payment: "繳費", event: "行程", checklist: "準備" };

/** D-6：「12/22（二）12:00 起」；只有日期時不寫時間。 */
/**
 * 事件標題結尾括號裡的穿戴事項（prompt 規則 16：「接小孩下課（穿背心、戴安全帽）」）拆成標籤顯示。
 * 只影響畫面，不改契約；沒有括號就回傳原標題、空清單。
 */
export function splitWearItems(title: string): { base: string; items: string[] } {
  const m = /^(.+?)\s*[（(]([^（）()]+)[）)]\s*$/.exec(title);
  if (!m) return { base: title, items: [] };
  // 去掉「參加者／學生請」這類開頭，只留「穿…／戴…」
  const items = m[2]!
    .split(/[、，,／/]|和|及/)
    .map((x) => x.trim().replace(/^(?:參加者|參加人員|學生|家長|小孩|孩子|幼兒|全體)?(?:請|需|須|要)?(?:自行)?/, ""))
    .filter(Boolean);
  // 每一項都要是「穿…／戴…」才算，避免「家長會（第二次）」被當成穿戴事項
  return items.length && items.every((x) => /^[穿戴]/.test(x)) ? { base: m[1]!, items } : { base: title, items: [] };
}

/** 地點 → Google 地圖搜尋連結（一般網址，不需金鑰；iPhone 有裝 App 會直接開 App）。 */
export function mapUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.trim())}`;
}

export function formatAvailableFrom(v: string, today?: string): string {
  const date = formatDate(v.slice(0, 10), today);
  return v.length > 10 ? `${date}${v.slice(11, 16)} 起` : `${date}起`;
}
