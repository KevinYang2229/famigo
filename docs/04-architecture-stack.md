# 系統架構與技術選型
決策：Web 驗證，App 正式 MVP 優先，完整 Web 延後。TypeScript 為主；原生擴充必要時 Swift/Kotlin。
| 層 | 候選技術 | 選擇理由／風險 |
|---|---|---|
| App | React Native + Expo Router + NativeWind | 延續 React；原生分享須 development build |
| Web | React + Vite + Tailwind | 官網及 demo；不先做完整管理介面 |
| 狀態 | TanStack Query、Zustand、Zod | 分離伺服器與本地狀態 |
| API | Hono + Cloudflare Workers | 低維運；CPU/記憶體限制須測 |
| 資料 | Supabase Auth/Postgres/Storage | RLS、私有文件；區域及費率待核 |
| 背景 | Queues、Cron | 至少一次投遞；冪等 |
| AI | Provider adapter、OCR first | 避免鎖定模型；原生 OCR 或容器待 PoC |
| 通知 | Expo Notifications、APNs/FCM | 需權限、收件回執；不保證送達 |
| 訂閱 | RevenueCat 或商店 API | 比較費率、驗簽及恢復購買 |
| 測試 | Vitest、Playwright、RNTL、Maestro | 真機測分享、推播、付費 |
| 部署 | GitHub Actions、EAS Build、Cloudflare | staging/prod 隔離 |
## 架構圖
```mermaid
flowchart TD
 A[App / Web Demo] --> B[API JWT + Membership Guard]
 A --> S[Private Storage signed upload]
 B --> D[(Postgres RLS)]
 B --> Q[Analysis Queue]
 Q --> W[AI Worker]
 W --> S
 W --> M[OCR / Vision / Model Adapter]
 W --> D
 C[Cron / Rules] --> D
 C --> N[Notification Queue]
 N --> P[Expo / APNs / FCM]
 P --> A
 I[Store webhook] --> B
```
## Monorepo
apps/mobile、apps/web、apps/api、apps/worker、apps/admin（最小營運）；packages/contracts、core、api-client、ai、design-tokens；supabase/migrations、tests；pnpm workspace + Turborepo。AI 密鑰只在 server；不可將 AI provider package 打包至 App。UI 不強求跨平台共用。
## 替代方案
Flutter 需引入 Dart；純 Swift/Kotlin 雙端維護較高；PWA 便於獲客但分享與推播限制。若 Expo 分享 PoC 失敗，先評估原生 extension 或調整入口，不直接承諾可行。
