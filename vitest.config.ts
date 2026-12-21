import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@famigo/contracts": r("./packages/contracts/src/index.ts"),
      "@famigo/core": r("./packages/core/src/index.ts"),
      "@famigo/ai": r("./packages/ai/src/index.ts"),
    },
  },
  test: { include: ["packages/*/src/**/*.test.ts", "scripts/**/*.test.ts"] },
});
