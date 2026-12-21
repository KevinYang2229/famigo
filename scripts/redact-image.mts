/**
 * 在本機把圖片的指定區塊塗黑（去識別用），不會上傳任何東西。
 *   pnpm real:redact <輸入圖> <輸出圖> x,y,w,h [x,y,w,h ...]
 * 座標以原圖像素計；不帶區塊時只印出圖片尺寸。
 * 塗黑會直接畫進像素並重新編碼，EXIF（含 GPS）不會保留。
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFile, writeFile } from "node:fs/promises";

const [input, output, ...boxes] = process.argv.slice(2);
if (!input) {
  console.error("用法：pnpm real:redact <輸入圖> <輸出圖> x,y,w,h [...]");
  process.exit(1);
}
const img = await loadImage(await readFile(input));
console.log(`尺寸 ${img.width}x${img.height}`);
if (!output) process.exit(0);

const canvas = createCanvas(img.width, img.height);
const ctx = canvas.getContext("2d");
ctx.drawImage(img, 0, 0);
ctx.fillStyle = "#000";
for (const b of boxes) {
  const [x, y, w, h] = b.split(",").map(Number);
  if ([x, y, w, h].some((n) => !Number.isFinite(n))) throw new Error(`區塊格式錯誤：${b}`);
  ctx.fillRect(x!, y!, w!, h!);
}
await writeFile(output, await canvas.encode("jpeg", 90));
console.log(`已塗黑 ${boxes.length} 個區塊 → ${output}`);
