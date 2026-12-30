# Famigo 手機版建置

從 `apps/mobile` 執行。專案為 `@kk2229/famigo`。沿用主程式 `com.kk2229.famigo.poc` 和分享擴充 `com.kk2229.famigo.poc.share-extension`。兩個目標均使用 `group.com.kk2229.famigo.poc`。僅主程式啟用遠端推播。

| profile | iOS 產物 | 推播環境 | 用途 |
| --- | --- | --- | --- |
| development | Debug 模擬器 | development | 本機畫面與互動檢查 |
| preview | Release 內部分發 | production | 已註冊 iPhone 驗收 |
| production | 商店版本 | production | TestFlight 或 App Store |

## 建置前確認

1. 在 [Expo 專案設定](https://expo.dev/accounts/kk2229/projects/famigo) 檢查每個環境的公開設定，欄位見 [.env.example](.env.example)。以 `eas project:info` 確認專案。正式與內測環境需有可連線的 HTTPS Platform，並使用對應的 Famigo Supabase。
2. 用 `eas credentials -p ios` 核對 Apple Developer 團隊、主 App 和分享擴充描述檔，以及主 App 使用的 APNs 金鑰。主 App 的識別碼需啟用 Push Notifications。更新能力後重新產生描述檔。請勿撤銷其他專案使用中的憑證。
3. 使用內部分發時，以 `eas device:create` 登記測試 iPhone，確認裝置在內測描述檔中。
4. 在 Platform 套用 021，啟動已配置工作金鑰的 Node 服務。詳見 Platform README 的 021 段落。

## 驗證與建置

僅檢查設定可執行 `EAS_BUILD_PROFILE=preview pnpm exec expo config --type introspect`，確認主 App 的 aps-environment 及 App Group。既有 ios 目錄未納入 Git，設定來源為 app.config.js 和 plugins/withFamigoEntitlements.js。使用本機原生專案時，請先保留原生自訂內容，再同步預建設定。

準備好後執行 `eas build -p ios --profile preview` 會提交內測建置並可能使用雲端額度。安裝後以兩個合成帳號驗收邀請、指派、背景收件、登出停用及分享擴充。商店建置使用 `eas build -p ios --profile production`，上架另行處理。
