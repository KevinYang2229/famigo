/** 把整理結果轉成 App 要顯示的幾行白話文字（計畫 B 第 2 步；畫面只求能驗收）。 */
import type { ExtractionResult } from "@famigo/contracts";
import { splitWearItems } from "@famigo/contracts/src/display";

export interface ItemSummary {
  typeLabel: "繳費" | "活動" | "準備";
  title: string;
  tags: string[];
  lines: string[];
  review: boolean;
}

const ymd = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${y}/${m}/${d}`;
};
const hm = (iso: string) => (iso.length > 10 ? ` ${iso.slice(11, 16)}` : "");
const twd = (minor: number) => `NT$${(minor / 100).toLocaleString("en-US")}`;

export function summarize(r: ExtractionResult): { scam: boolean; items: ItemSummary[] } {
  const scam = r.warnings.some((w) => w.code === "SUSPICIOUS_MESSAGE");
  const items = r.items.map((it): ItemSummary => {
    const lines: string[] = [];
    let title = it.title;
    let tags: string[] = [];
    if (it.type === "payment") {
      if (it.dueDate) lines.push(`期限 ${ymd(it.dueDate)}`);
      if (it.amountMinor != null) lines.push(twd(it.amountMinor));
    } else if (it.type === "event") {
      const when = it.startAt ?? it.allDayDate;
      if (when) lines.push(`${ymd(when)}${hm(when)}`);
      ({ base: title, items: tags } = splitWearItems(it.title));
    } else {
      if (it.dueDate) lines.push(`期限 ${ymd(it.dueDate)}`);
      tags = it.entries;
    }
    if (it.location) lines.push(`地點：${it.location}`);
    return { typeLabel: it.type === "payment" ? "繳費" : it.type === "event" ? "活動" : "準備", title, tags, lines, review: it.needsReview };
  });
  return { scam, items };
}
