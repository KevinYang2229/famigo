/**
 * docs/03 日期規則：預設 Asia/Taipei；民國年轉西元須保留原文；
 * 缺年、相對日期、星期不一致均需提示確認；不得自行補齊未知日期。
 */

/** 全形英數與符號轉半形、全形空白轉半形（1:1 長度，位置不變）。 */
export function normalizeText(s: string): string {
  return s
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ");
}

export interface DateMention {
  raw: string;
  index: number;
  year: number | null;
  month: number;
  day: number;
  roc: boolean;
  /** 0=日 … 6=六；原文未標示則 null */
  weekday: number | null;
  /** 年份已知且原文有星期時才判斷；否則 null */
  weekdayMismatch: boolean | null;
  iso: string | null;
}

const WEEKDAY: Record<string, number> = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const WD_RE = /^\s*(?:\(\s*(?:週|周|星期|禮拜)?\s*([一二三四五六日天])\s*\)|(?:週|周|星期|禮拜)([一二三四五六日天]))/;

const PATTERNS: { re: RegExp; kind: "ymd" | "md" }[] = [
  { re: /(?:民國\s*)?(?<!\d)(\d{2,4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日號]?/g, kind: "ymd" },
  { re: /(?<![\d/.\-])(\d{2,4})[/.\-](\d{1,2})[/.\-](\d{1,2})(?![\d/.\-])/g, kind: "ymd" },
  { re: /(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*[日號]/g, kind: "md" },
  { re: /(?<![\d/.])(\d{1,2})\/(\d{1,2})(?![\d/])/g, kind: "md" },
];

const pad = (n: number) => String(n).padStart(2, "0");

function validYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function weekdayOf(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function findDateMentions(input: string): DateMention[] {
  const text = normalizeText(input);
  const taken: [number, number][] = [];
  const out: DateMention[] = [];
  const overlaps = (s: number, e: number) => taken.some(([a, b]) => s < b && e > a);

  for (const { re, kind } of PATTERNS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const start = m.index!;
      let end = start + m[0].length;
      if (overlaps(start, end)) continue;

      let year: number | null = null;
      let roc = false;
      let month: number;
      let day: number;
      if (kind === "ymd") {
        const yRaw = m[1]!;
        const y = Number(yRaw);
        if (yRaw.length === 4) {
          if (y < 1900 || y > 2199) continue;
          year = y;
        } else {
          if (y < 1 || y > 199) continue;
          year = y + 1911;
          roc = true;
        }
        month = Number(m[2]);
        day = Number(m[3]);
        if (!validYmd(year, month, day)) continue;
      } else {
        month = Number(m[1]);
        day = Number(m[2]);
        if (!validYmd(2024, month, day)) continue; // 閏年容許 2/29
      }

      const wd = WD_RE.exec(text.slice(end));
      let weekday: number | null = null;
      if (wd) {
        weekday = WEEKDAY[(wd[1] ?? wd[2])!]!;
        end += wd[0].length;
      }
      const weekdayMismatch = weekday !== null && year !== null ? weekdayOf(year, month, day) !== weekday : null;

      taken.push([start, end]);
      out.push({
        raw: input.slice(start, end).trim(),
        index: start,
        year,
        month,
        day,
        roc,
        weekday,
        weekdayMismatch,
        iso: year !== null ? `${year}-${pad(month)}-${pad(day)}` : null,
      });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

export interface RelativeDateMention {
  raw: string;
  index: number;
}

const RELATIVE_RE =
  /大後天|後天|明天|明日|今天|今日|(?:下下|下|本|這)(?:個)?(?:週|周|星期|禮拜)[一二三四五六日天]?|下(?:個)?月(?!\d)|月底|週末|周末/g;

/** 偵測相對日期；刻意不解析成絕對日期，交由使用者確認。 */
export function findRelativeDates(input: string): RelativeDateMention[] {
  const text = normalizeText(input);
  return [...text.matchAll(RELATIVE_RE)].map((m) => ({ raw: m[0], index: m.index! }));
}
