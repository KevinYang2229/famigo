# G0–G2 工作清單與 Blocker（2026-12-21）

依 README「第一個開發任務」與 09 Gate：未通過 G0–G2 不開發完整 App。本輪只交付契約、AI 防線、合成樣本與評估/成本工具。

## 工作清單
| # | 項目 | Gate | 狀態 |
|---|---|---|---|
| 1 | Monorepo（pnpm workspace、TS strict、Vitest） | G1 | ✅ 完成；Turborepo 待 apps 出現再加 |
| 2 | `@famigo/contracts`：擷取 schema v1（docs/06）、錯誤格式（docs/05） | G1 | ✅ |
| 3 | `@famigo/core`：日期規則（民國年/缺年/相對/星期）、金額、AI 輸出 guard、成本公式 | G1/G2 | ✅ |
| 4 | 100 份合成文字樣本（11 類）＋評估管線（precision/recall/F1、JSON 合格率、無根據值率、CER） | G2 | ✅ 文字 100＋合成影像 100＋壓力影像 40；真實照片見 B-4 |
| 5 | `@famigo/ai`：Claude Haiku 5.5 文字擷取、影像 OCR→擷取、prompt extract-v3／ocr-v1 | G2 | ✅ 已實測 |
| 6 | 合成通知 Web demo（`apps/web`，`pnpm web:dev`） | G1 | ✅ 5 張範例通知 → 候選事項（原文螢光標示、可編輯、需確認提示）→ 確認建立 → 待辦清單；使用 Haiku 5.5 預錄結果，不上傳、不保存、不呼叫付費 API。待：使用者實際操作觀察（G1 出口）、高擬真設計稿人工批准（docs/08） |
| 7 | 原生分享、推播真機 PoC | G2 | ⛔ B-2、B-3 |
| 8 | G0 市場訪談、競品、商標 | G0 | ⛔ 需人工，非程式工作 |

## Blocker（不猜測，待決策）
- **B-1 模型與費率**：✅ 模型已決定為 `claude-haiku-5-5`（2026-12-21）。adapter：`packages/ai/src/anthropic-provider.ts`；定價：`packages/core/src/claude-pricing.ts`（$0.10/$0.50 per MTok，提示 >100K 改 $0.50/$2.50；快取寫 1.25x、讀 0.1x）。
  實測（2026-12-21，100 份合成文字樣本，effort=low）：
  | 指標 | Gate | extract-v1 | extract-v2 |
  |---|---|---|---|
  | JSON 合格率 | ≥99% | 100% | 100% |
  | 事項 F1 | ≥95% | 100% | 100% |
  | 日期 precision / recall | ≥98% / ≥90% | 100% / 96% | 100% / 96% |
  | 金額 precision / recall | ≥98% / ≥90% | 100% / 100% | 100% / 98.7% |
  | 無根據值率 | ≤1% | 2.6% ❌ | 0.0% ✅ |
  | 單次 p95 | ≤30s | 4.3s | 4.8s |
  | 平均成本 | ≤NT$0.10 | NT$0.0065 | NT$0.0087 |

  v1 未過：清單日期從「當天」推論自其他句子（guard 已擋下）。v2 prompt 要求 evidence 必須包含日期原文，重測後全數通過。

  **extract-v3（目前版本）**：補「元＝新台幣」與「[?] 一律 null」規則；guard 修正 OCR 斷行（「2027\n/1/18」）與數字間空格（「1 2 0 0元」）會誤殺正確值的問題。
  | 測試組 | 筆數 | F1 | 日期 P/R | 金額 P/R | 無根據 | 需確認召回 | CER | p95 | 平均成本 |
  |---|---|---|---|---|---|---|---|---|---|
  | 文字 | 100 | 100% | 100%/97% | 100%/100% | 0% | 100% | – | 4.7s | NT$0.0085 |
  | 合成影像（clean/photo/blur/dim） | 100 | 100% | 100%/98% | 100%/100% | 0% | 100% | 0.0% | 6.9s | NT$0.0127 |
  | 壓力影像（重度模糊/低解析/高壓縮/反光） | 40 | 100% | 100%/97.7% | 100%/97.7% | 0% | 100% | 0.4% | 7.3s | NT$0.0129 |

  所有遺漏都是保守回 null＋needsReview，**三組皆無填錯的日期或金額**。反光遮住的字 OCR 以 [?] 標示、不猜測。
  限制：合成圖片由電腦字型產生，比真實手機照片乾淨（CER 幾乎為 0），不能代表真實拍攝；樣本為自製，小樣本不外推（docs/09）。prompt 是在同一組樣本上調整的，有過度貼合風險，需以新樣本驗證。
  剩餘：(a) 真實（去識別）通知照片、截圖、PDF 尚未測；(b) 正式編預算前請到官方 Pricing 頁核對價格；(c) 資料處理/保存條款待法務審查（docs/07）；(d) 匯率 32.5 仍是假設值。
- **B-2 原生分享**：iOS Share Extension／Android ACTION_SEND 需 Expo development build 與真機；LINE 實際分享 MIME 未知。PoC 驗收見 docs/12。
- **B-3 推播**：APNs/FCM 憑證、Expo 帳號。
- **B-4 影像樣本**：🟡 真實樣本工具已就緒（`pnpm real:new`／`real:check`／`model:run --real`，支援照片、截圖、PDF、文字；說明見 docs/poc/real-samples.md）。合成影像已測（`pnpm images:render`、`pnpm model:run --mode image`），OCR 採 Claude Haiku 5.5（OCR first：先轉錄、再擷取、guard 以轉錄文字比對）。仍需人工提供：真實拍攝的去識別通知、LINE 截圖、掃描 PDF、密碼 PDF（禁止真實兒童資料）。原生 OCR 是否能取代雲端以降低成本／隱私風險，待真機 PoC 比較。

## 待確認決策
- **D-1 缺年日期**：docs/06 範例允許模型填年份並 needsReview；docs/03 寫「AI 不可自行補齊未知日期」。prompt v1 採 06：可提議年份但強制 needsReview＋MISSING_YEAR（guard 強制）。若改為一律 null，修改 `packages/ai/src/prompt.ts` 並升版。
- **D-2 相對日期**：prompt v1 要求回 null＋RELATIVE_DATE；若模型仍給日期，guard 保留但強制確認。
- **D-4 effort 與 max_tokens**：Haiku 5.5 的思考無法以 budget 限制，且思考 token 也算在 max_tokens 內。v1 設 effort=low、max_tokens=8000（docs/06 的 2000 改為「可見輸出」目標）。實跑後依品質與成本調整。
- **D-3 注入防護**：guard 以啟發式移除依據為指令文字的項目；主要防線仍是 AI 無寫入/付款/通知權限＋成人確認。
