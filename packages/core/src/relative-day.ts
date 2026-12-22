import { normalizeText } from "./dates";

/**
 * D-12（2026-12-22，使用者實測回饋）：「今天／明天／後天」以收到通知的日期換算成日期，年份即收到日期的年份。
 * 由程式換算、不靠 AI 推測；事項仍標「需確認」（docs/03：相對日期提示確認）。
 * 「本週五」「下週三」「月底」等以週或月為準的說法，各家定義不一，仍留空由家長填。
 */
const DAY_WORDS: [RegExp, number][] = [
  [/大後天/, 3],
  [/後天/, 2],
  [/明天|明日|明早|明晚/, 1],
  [/今天|今日|今晚|今早|本日|當日/, 0],
];

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
};

export function resolveRelativeDay(text: string, referenceDate: string): { iso: string; raw: string } | null {
  const t = normalizeText(text);
  let best: { iso: string; raw: string; index: number } | null = null;
  for (const [re, offset] of DAY_WORDS) {
    const m = re.exec(t);
    if (m && (!best || m.index < best.index)) best = { iso: addDays(referenceDate, offset), raw: m[0], index: m.index };
  }
  return best ? { iso: best.iso, raw: best.raw } : null;
}

const PM = /下午|晚上|傍晚|今晚|明晚|夜間/;
const NOON = /中午/;
/** 有時段前綴的「點／時」寫法，或任何 HH:mm 寫法 */
const TIME_RE =
  /(上午|早上|清晨|早|下午|晚上|傍晚|今晚|明晚|中午|夜間)?\s*(\d{1,2})\s*(?:[:：](\d{2})|點\s*(半|\d{1,2}\s*分?)?|時\s*(?:(\d{1,2})\s*分)?)/g;

/** 原文中的第一個時刻（24 小時制 HH:mm）；沒有時段前綴的「點／時」不採用（可能是「第3點」）。 */
export function findClockTime(text: string): { hhmm: string; raw: string } | null {
  const t = normalizeText(text);
  for (const m of t.matchAll(TIME_RE)) {
    const [raw, prefix, hStr, colonMin, dianMin, shiMin] = m;
    const colon = colonMin !== undefined;
    if (!colon && !prefix) continue;
    // 排除日期（12/24）與金額等：冒號寫法前後不可緊接斜線
    let h = Number(hStr);
    let min = colon ? Number(colonMin) : dianMin === "半" ? 30 : dianMin ? Number(dianMin.replace(/\D/g, "")) : shiMin ? Number(shiMin) : 0;
    if (prefix && PM.test(prefix) && h < 12) h += 12;
    if (prefix && NOON.test(prefix) && h < 11) h += 12;
    if (h > 23 || min > 59) continue;
    return { hhmm: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, raw };
  }
  return null;
}
