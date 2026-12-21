// 對 demo 各狀態跑 axe（WCAG 2.1 A/AA），並檢查頁面沒有水平卷軸（WCAG 1.4.10 重排）。用法：先 build，再 node --experimental-strip-types 或 tsx 執行。
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { createServer } from "vite";

const server = await createServer({ root: new URL("..", import.meta.url).pathname, server: { port: 4318, strictPort: true }, logLevel: "error" });
await server.listen();
// 沿用本機已安裝的 headless Chromium；設定 PW_CHROMIUM 可指定其他路徑
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
let failures = 0;
for (const [w, h] of [[360, 780], [375, 812], [1280, 900]] as const) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("http://localhost:4318/");
  const states: [string, () => Promise<void>][] = [
    ["初始", async () => {}],
    ["個人通知", async () => page.getByRole("radio", { name: "整理我的通知" }).locator("..").click()],
    ["沒寫年份", async () => page.getByText("沒寫年份的期限", { exact: true }).click()],
    ["夾帶指示", async () => page.getByText("夾帶奇怪指示的通知", { exact: true }).click()],
    ["建立後", async () => page.getByRole("button", { name: /建立 \d+ 件事/ }).click()],
  ];
  for (const [name, act] of states) {
    await act();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const v of r.violations) {
      failures += 1;
      console.log(`[${w}px ${name}] ${v.id} (${v.impact}): ${v.help}`);
      for (const n of v.nodes.slice(0, 3)) console.log("   ", n.target.join(" "), "|", n.failureSummary?.split("\n")[1]?.trim());
    }
    const { sw, vw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }));
    if (sw > vw) {
      failures += 1;
      console.log(`[${w}px ${name}] 水平卷軸：頁面寬 ${sw}px > 視窗 ${vw}px`);
    }
    console.log(`[${w}px ${name}] violations=${r.violations.length} passes=${r.passes.length}`);
  }
  await context.close();
}
await browser.close();
await server.close();
process.exit(failures ? 1 : 0);
