import { writeFile, mkdir } from "node:fs/promises";
import { generateSamples } from "@famigo/ai";

const out = "tests/fixtures/synthetic-v1.json";
const samples = generateSamples();
await mkdir("tests/fixtures", { recursive: true });
await writeFile(
  out,
  JSON.stringify({ version: "synthetic-v1", seed: 20261221, note: "全部為自製合成資料，不含真實兒童資料", samples }, null, 2) + "\n",
);
const byCat = samples.reduce<Record<string, number>>((a, s) => ((a[s.category] = (a[s.category] ?? 0) + 1), a), {});
console.log(`wrote ${samples.length} samples → ${out}`);
console.table(byCat);
