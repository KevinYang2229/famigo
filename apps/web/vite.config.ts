import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@famigo/contracts": r("../../packages/contracts/src/index.ts"),
      // demo 只需要金額格式化與詐騙原因，直接指向該模組，避免把 guard 與 zod 打包進前端
      "@famigo/core/amounts": r("../../packages/core/src/amounts.ts"),
      "@famigo/core/scam": r("../../packages/core/src/scam.ts"),
      "@famigo/core/postponed": r("../../packages/core/src/postponed.ts"),
      "@famigo/core": r("../../packages/core/src/index.ts"),
    },
  },
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"] },
});
