// 把 PoC 伺服器函式打包成單一檔案，放進 dist/api（與靜態網頁一起部署到 Vercel）
import { build } from "esbuild";
import { writeFile } from "node:fs/promises";

await build({
  entryPoints: ["server/poc-extract.vercel.ts"],
  outfile: "dist/api/poc/extract.mjs",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  // 打包進來的 CommonJS 套件可能用到 require
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  minify: false,
  legalComments: "none",
  logLevel: "warning",
});
await writeFile(
  "dist/vercel.json",
  JSON.stringify({ functions: { "api/poc/extract.mjs": { maxDuration: 60 } } }, null, 2) + "\n",
);
console.log("built dist/api/poc/extract.mjs");
