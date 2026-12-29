import type { CloudTask } from "./taskSync";
export const shoppingTag = "【採買】";
export function shoppingRows(rows: CloudTask[]) {
  return rows
    .filter((row) => row.title.startsWith(shoppingTag) && row.title.slice(shoppingTag.length).trim())
    .sort((a, b) => Number(a.done) - Number(b.done));
}
export function shoppingTitle(input: string) {
  const title = input.trim();
  return title.startsWith(shoppingTag) ? title : shoppingTag + title;
}
