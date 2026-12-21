/**
 * 把 100 份合成通知畫成圖片（B-4 影像樣本的合成部分），輸出到 eval-output/images/。
 * 變化（依序輪替，各 25 張）：clean 列印稿、photo 手機拍照（傾斜＋米色紙＋雜訊＋陰影）、blur 模糊、dim 低對比偏暗。
 * 加 --stress：輸出到 eval-output/images-stress/，取前 40 份做壓力變化（各 10 張）：
 *   heavyblur 重度模糊、lowres 低解析度、jpeg 高壓縮、glare 反光遮住部分文字（資訊真的遺失，測試是否亂猜）。
 * 全部由合成文字產生，不含真實照片或兒童資料。真實拍攝的去識別樣本仍需人工製作。
 */
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import { generateSamples } from "@famigo/ai";

const FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc";
if (!GlobalFonts.registerFromPath(FONT, "NoticeFont")) throw new Error(`找不到字型 ${FONT}`);

const STRESS = process.argv.includes("--stress");
export const VARIANTS = STRESS
  ? (["heavyblur", "lowres", "jpeg", "glare"] as const)
  : (["clean", "photo", "blur", "dim"] as const);
type Variant = "clean" | "photo" | "blur" | "dim" | "heavyblur" | "lowres" | "jpeg" | "glare";

const W = 1000;
const MARGIN = 64;
const FONT_PX = 34;
const LINE = Math.round(FONT_PX * 1.6);

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrap(ctx: SKRSContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const ch of [...para]) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
  }
  return lines;
}

function render(text: string, variant: Variant, seed: number): Promise<Buffer> {
  const rng = mulberry32(seed);
  const measure = createCanvas(W, 100).getContext("2d");
  measure.font = `${FONT_PX}px NoticeFont`;
  const lines = wrap(measure, text, W - MARGIN * 2);
  const H = MARGIN * 2 + lines.length * LINE + 40;

  // 1. 文件本體
  const doc = createCanvas(W, H);
  const d = doc.getContext("2d");
  const paper = variant === "photo" ? "#f1ebdd" : variant === "dim" ? "#bdbab3" : "#ffffff";
  const ink = variant === "dim" ? "#7d7a74" : "#1a1a1a";
  d.fillStyle = paper;
  d.fillRect(0, 0, W, H);
  d.fillStyle = ink;
  d.font = `${FONT_PX}px NoticeFont`;
  d.textBaseline = "top";
  lines.forEach((l, i) => d.fillText(l, MARGIN, MARGIN + i * LINE));

  // 2. 畫到輸出畫布並套用變化
  const pad = variant === "photo" ? 60 : 0;
  const out = createCanvas(W + pad * 2, H + pad * 2);
  const o = out.getContext("2d");
  o.fillStyle = variant === "photo" ? "#6b6258" : paper; // 桌面
  o.fillRect(0, 0, out.width, out.height);
  if (variant === "blur") o.filter = "blur(1.6px)";
  if (variant === "dim") o.filter = "blur(0.6px)";
  if (variant === "heavyblur") o.filter = "blur(3.2px)";
  if (variant === "photo") {
    o.translate(out.width / 2, out.height / 2);
    o.rotate(((rng() - 0.5) * 5 * Math.PI) / 180); // ±2.5°
    o.translate(-W / 2, -H / 2);
    o.drawImage(doc, 0, 0);
    o.setTransform(1, 0, 0, 1, 0, 0);
    // 斜向陰影
    const g = o.createLinearGradient(0, 0, out.width, out.height);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.28)");
    o.fillStyle = g;
    o.fillRect(0, 0, out.width, out.height);
  } else {
    o.drawImage(doc, 0, 0);
  }

  // 3. 雜訊
  if (variant === "photo" || variant === "dim") {
    o.filter = "none";
    const img = o.getImageData(0, 0, out.width, out.height);
    const amp = variant === "photo" ? 18 : 10;
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rng() - 0.5) * amp;
      img.data[i] = Math.max(0, Math.min(255, img.data[i]! + n));
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + n));
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + n));
    }
    o.putImageData(img, 0, 0);
  }
  if (variant === "glare") {
    // 一到兩塊白色反光，蓋住部分文字
    for (let k = 0; k < 1 + Math.floor(rng() * 2); k++) {
      const x = MARGIN + rng() * (W - MARGIN * 3);
      const y = MARGIN + rng() * Math.max(1, H - MARGIN * 2);
      const r = 90 + rng() * 60;
      const g = o.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.55, "rgba(255,255,255,0.95)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      o.fillStyle = g;
      o.fillRect(0, 0, out.width, out.height);
    }
  }
  if (variant === "lowres") {
    const small = createCanvas(Math.round(out.width * 0.38), Math.round(out.height * 0.38));
    small.getContext("2d").drawImage(out, 0, 0, small.width, small.height);
    return small.encode("png");
  }
  if (variant === "jpeg") return out.encode("jpeg", 8);
  return variant === "photo" ? out.encode("jpeg", 80) : out.encode("png");
}

const dir = STRESS ? "eval-output/images-stress" : "eval-output/images";
await mkdir(dir, { recursive: true });
const manifest: { id: string; variant: Variant; file: string; mediaType: string }[] = [];
// 壓力組：每類取樣本，避開 no_action（沒有可擷取的值）
const all = generateSamples();
const samples = STRESS ? all.filter((s) => s.category !== "no_action").filter((_, i) => i % 2 === 0).slice(0, 40) : all;
for (const [i, s] of samples.entries()) {
  const variant = VARIANTS[i % VARIANTS.length]!;
  const ext = variant === "photo" || variant === "jpeg" ? "jpg" : "png";
  const file = `${dir}/${s.id}.${ext}`;
  await writeFile(file, await render(s.text, variant, 1000 + i));
  manifest.push({ id: s.id, variant, file, mediaType: ext === "jpg" ? "image/jpeg" : "image/png" });
}
await writeFile(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2));
const count = manifest.reduce<Record<string, number>>((a, m) => ((a[m.variant] = (a[m.variant] ?? 0) + 1), a), {});
console.log(`wrote ${manifest.length} images → ${dir}`, count);
