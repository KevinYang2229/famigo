import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "famigo-local-poc",
      apply: "serve",
      configureServer(server) {
        const env = loadEnv(server.config.mode, r("../.."), ["ANTHROPIC_API_KEY", "POC_"]);
        for (const key of ["ANTHROPIC_API_KEY", "POC_INVITE_CODES", "POC_DAILY_LIMIT"]) {
          if (env[key]) process.env[key] ??= env[key];
        }
        server.middlewares.use((req, res, next) => {
          if (req.url?.split("?")[0] !== "/api/poc/extract") return next();
          server.ssrLoadModule("/server/poc-extract.vercel.ts")
            .then(({ default: handler }) => handler(req, res))
            .catch(next);
        });
      },
    },
  ],
  resolve: {
    alias: {
      "@famigo/contracts/poc-constants": r("../../packages/contracts/src/poc-constants.ts"),
      "@famigo/contracts/poc-client": r("../../packages/contracts/src/poc-client.ts"),
      "@famigo/contracts/display": r("../../packages/contracts/src/display.ts"),
      "@famigo/contracts": r("../../packages/contracts/src/index.ts"),
      // demo 只需要金額格式化與詐騙原因，直接指向該模組，避免把 guard 與 zod 打包進前端
      "@famigo/core/amounts": r("../../packages/core/src/amounts.ts"),
      "@famigo/core/scam": r("../../packages/core/src/scam.ts"),
      "@famigo/core/postponed": r("../../packages/core/src/postponed.ts"),
      "@famigo/core/review": r("../../packages/core/src/review.ts"),
      "@famigo/core": r("../../packages/core/src/index.ts"),
    },
  },
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"] },
});
