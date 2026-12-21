import { normalizeText } from "./dates";

export interface AmountMention {
  raw: string;
  index: number;
  /** 新台幣元的百分之一 */
  minor: number;
}

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?`;
const PATTERNS = [
  new RegExp(String.raw`(?:NT\$|NTD|新[台臺]幣)\s*${NUM}\s*(?:元|塊)?`, "g"),
  new RegExp(String.raw`\$\s*${NUM}`, "g"),
  new RegExp(String.raw`(?<![\d.,])${NUM}\s*(?:元|塊錢|塊)(?!旦)`, "g"),
];

export function findAmounts(input: string): AmountMention[] {
  const text = normalizeText(input);
  const taken: [number, number][] = [];
  const out: AmountMention[] = [];
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const s = m.index!;
      const e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      taken.push([s, e]);
      const whole = Number(m[1]!.replace(/,/g, ""));
      const frac = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
      out.push({ raw: input.slice(s, e), index: s, minor: whole * 100 + frac });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

export function formatTwd(minor: number): string {
  return `NT$${(minor / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
