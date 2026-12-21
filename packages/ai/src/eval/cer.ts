import { normalizeText } from "@famigo/core";

const squash = (s: string) => normalizeText(s).replace(/\s+/g, "");

/** 字元錯誤率（Levenshtein / 參考長度），忽略空白與全半形差異。 */
export function charErrorRate(reference: string, hypothesis: string): number {
  const a = [...squash(reference)];
  const b = [...squash(hypothesis)];
  if (a.length === 0) return b.length === 0 ? 0 : 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return Math.min(1, prev[b.length]! / a.length);
}
