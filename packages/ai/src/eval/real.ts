import { readdir, readFile, access } from "node:fs/promises";
import { extname, join } from "node:path";
import { z } from "zod";
import type { EvalSample } from "./types";

/**
 * 真實（去識別）樣本：放在 git 忽略的資料夾，每份一個子資料夾：
 *   <root>/<id>/label.json ＋ 原始檔（照片、截圖、PDF），或只有 label.json（純文字，原文放 transcript）
 * consent 與 deidentified 必須為 true，否則不載入。標註由人工獨立完成，不先看模型輸出。
 */
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const ExpectedItemSchema = z
  .object({
    type: z.enum(["payment", "event", "checklist"]),
    title: z.string().min(1),
    evidence: z.string().min(1),
    date: IsoDate.nullable(),
    time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    dateMayBeNull: z.boolean().optional(),
    amountMinor: z.number().int().nonnegative().nullable().optional(),
    entries: z.array(z.string().min(1)).optional(),
    mustReview: z.boolean(),
    /** D-6：有標註才評分 */
    location: z.string().min(1).nullable().optional(),
    availableFrom: z.string().nullable().optional(),
    hoursNote: z.string().min(1).nullable().optional(),
  })
  .strict();

export const RealLabelSchema = z
  .object({
    id: z.string().regex(/^[\w-]+$/),
    referenceDate: IsoDate,
    consent: z.literal(true, { errorMap: () => ({ message: "需取得提供者同意（consent: true）" }) }),
    deidentified: z.literal(true, { errorMap: () => ({ message: "需完成去識別（deidentified: true）" }) }),
    source: z.enum(["photo", "screenshot", "scan", "pdf", "text"]),
    file: z.string().optional(),
    /** 人工逐字轉錄；用於計算 OCR 字元錯誤率。純文字樣本必填 */
    transcript: z.string().optional(),
    notes: z.string().optional(),
    expected: z.object({ items: z.array(ExpectedItemSchema) }).strict(),
  })
  .strict()
  .superRefine((l, ctx) => {
    if (l.source !== "text" && !l.file) ctx.addIssue({ code: "custom", path: ["file"], message: "照片、截圖、掃描、PDF 需要 file" });
    if (l.source === "text" && !l.transcript) ctx.addIssue({ code: "custom", path: ["transcript"], message: "純文字樣本需要 transcript" });
  });
export type RealLabel = z.infer<typeof RealLabelSchema>;

const MEDIA: Record<string, NonNullable<EvalSample["mediaType"]>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export async function loadRealSamples(root: string): Promise<{ samples: EvalSample[]; errors: { id: string; message: string }[] }> {
  const samples: EvalSample[] = [];
  const errors: { id: string; message: string }[] = [];
  const dirs = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  for (const dir of dirs) {
    const raw = await readFile(join(root, dir, "label.json"), "utf8").catch(() => null);
    if (raw == null) {
      errors.push({ id: dir, message: "缺少 label.json" });
      continue;
    }
    let parsed;
    try {
      parsed = RealLabelSchema.safeParse(JSON.parse(raw));
    } catch (e) {
      errors.push({ id: dir, message: `label.json 不是有效 JSON：${String(e)}` });
      continue;
    }
    if (!parsed.success) {
      errors.push({ id: dir, message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("；") });
      continue;
    }
    const l = parsed.data;
    let file: string | undefined;
    let mediaType: EvalSample["mediaType"];
    if (l.file) {
      file = join(root, dir, l.file);
      mediaType = MEDIA[extname(l.file).toLowerCase()];
      if (!mediaType) {
        errors.push({ id: l.id, message: `不支援的檔案類型 ${extname(l.file)}（支援 jpg、png、webp、pdf）` });
        continue;
      }
      if (!(await access(file).then(() => true, () => false))) {
        errors.push({ id: l.id, message: `找不到檔案 ${l.file}` });
        continue;
      }
    }
    samples.push({
      id: l.id,
      category: l.source,
      synthetic: false,
      referenceDate: l.referenceDate,
      text: l.transcript ?? "",
      expected: { items: l.expected.items },
      file,
      mediaType,
    });
  }
  return { samples, errors };
}
