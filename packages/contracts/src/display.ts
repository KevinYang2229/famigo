/** 網頁與 App 共用的顯示用小工具；不依賴 zod、DOM 或原生模組。 */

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
