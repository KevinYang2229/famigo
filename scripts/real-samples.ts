/**
 * 真實（去識別）樣本工具。資料夾預設 samples-private/（已被 git 忽略）。
 *   pnpm real:new <id> [檔案路徑]   建立 <id>/label.json 範本，並把檔案複製進去
 *   pnpm real:check                 檢查所有標註；列出無法載入的樣本與原因
 * 標註說明：docs/poc/real-samples.md
 */
import { copyFile, mkdir, writeFile, access } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { loadRealSamples } from "@famigo/ai";

const ROOT = process.env.REAL_SAMPLES_DIR ?? "samples-private";
const [cmd, id, file] = process.argv.slice(2);

if (cmd === "new") {
  if (!id || !/^[\w-]+$/.test(id)) {
    console.error("用法：pnpm real:new <id> [檔案]；id 只能用英數、底線、連字號（不要用姓名或學校名）");
    process.exit(1);
  }
  const dir = join(ROOT, id);
  if (await access(dir).then(() => true, () => false)) {
    console.error(`${dir} 已存在`);
    process.exit(1);
  }
  await mkdir(dir, { recursive: true });
  let fileName: string | undefined;
  if (file) {
    fileName = `source${extname(file).toLowerCase()}`;
    await copyFile(file, join(dir, fileName));
  }
  const ext = fileName ? extname(fileName) : "";
  const source = !fileName ? "text" : ext === ".pdf" ? "pdf" : "photo";
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const template = {
    id,
    referenceDate: today,
    consent: false,
    deidentified: false,
    source,
    ...(fileName ? { file: fileName } : {}),
    transcript: "",
    notes: "",
    expected: {
      items: [
        { type: "payment", title: "", evidence: "", date: null, amountMinor: null, mustReview: false },
      ],
    },
  };
  await writeFile(join(dir, "label.json"), JSON.stringify(template, null, 2) + "\n");
  console.log(`已建立 ${join(dir, "label.json")}${file ? `（原檔已複製為 ${fileName}，來源 ${basename(file)}）` : ""}`);
  console.log("請依 docs/poc/real-samples.md 填寫；確認同意與去識別後，把 consent、deidentified 改為 true。");
} else if (cmd === "check") {
  const exists = await access(ROOT).then(() => true, () => false);
  if (!exists) {
    console.log(`${ROOT}/ 還不存在；用 pnpm real:new 建立第一份樣本。`);
    process.exit(0);
  }
  const { samples, errors } = await loadRealSamples(ROOT);
  const byType = samples.reduce<Record<string, number>>((a, s) => ((a[s.category] = (a[s.category] ?? 0) + 1), a), {});
  console.log(`可用樣本 ${samples.length} 份`, byType);
  console.log(`標註事項共 ${samples.reduce((a, s) => a + s.expected.items.length, 0)} 件`);
  for (const e of errors) console.log(`✗ ${e.id}：${e.message}`);
  process.exit(errors.length ? 1 : 0);
} else {
  console.error("用法：pnpm real:new <id> [檔案]  |  pnpm real:check");
  process.exit(1);
}
