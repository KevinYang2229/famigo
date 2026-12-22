import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // App（Metro）用子路徑引用不含 zod 的檔案；要排在 "@famigo/contracts" 之前
      "@famigo/contracts/src": r("./packages/contracts/src"),
      "@famigo/contracts": r("./packages/contracts/src/index.ts"),
      "@famigo/core/src": r("./packages/core/src"),
      "@famigo/core": r("./packages/core/src/index.ts"),
      "@famigo/ai": r("./packages/ai/src/index.ts"),
    },
  },
  test: { include: ["packages/*/src/**/*.test.ts", "scripts/**/*.test.ts", "apps/mobile/src/**/*.test.ts"] },
});
