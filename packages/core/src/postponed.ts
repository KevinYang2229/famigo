import { normalizeText } from "./dates";

/**
 * D-8（2026-12-21 決定）：活動已延期、新日期還沒公布 → 仍建立「等待新日期」的待辦，原日期清空。
 * 只看同一句：「延期／改期／延後」後面接「另行通知／待定…」。
 * 有條件的延期（如遇雨、若遇颱風）原日期仍有效，不算；已寫出新日期的延期也不算。
 */
const POSTPONED_RE =
  /(?:延期|改期|延後|順延)[^。；;！？\n]{0,20}?(?:另行通知|另行公告|另訂|再行?通知|另外通知|待定|未定)/;
const CONDITIONAL_RE = /如遇|若遇|如果|若有|若因|倘若|萬一/;

/** 回傳原文中表示「延期、新日期未定」的那段文字；沒有則回 null。 */
export function waitingForNewDate(text: string): string | null {
  for (const sentence of normalizeText(text).split(/[。；;！？\n]/)) {
    if (CONDITIONAL_RE.test(sentence)) continue;
    const m = POSTPONED_RE.exec(sentence);
    if (m) return m[0];
  }
  return null;
}
