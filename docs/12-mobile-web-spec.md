# App / Web 平台規格
App：React Native + Expo，iOS/Android；版本支援範圍依 SDK 與目標家庭裝置調查定案。Web 初期只有官網、合成通知 demo、候補登記；不保存訪客私人文件，若開放真實文件須先登入及同意。
## 原生 PoC
iOS Share Extension（Swift/共享容器）、Android ACTION_SEND/多檔（必要 Kotlin）；確認 LINE 實際可分享的 MIME 與來源，不能承諾直接讀取群組。分享只暫存、顯示確認後上傳；取消清除暫存。冷啟動、鎖屏、離線、逾時及多帳號切換均測試。Expo Go 不足，使用 development build。
## 通知
APNs/FCM 透過 Expo；token 綁裝置與登入者，登出撤銷。鎖屏預設不顯示兒童姓名/金額；點擊深連結仍驗證權限。每日摘要採本地時區與靜音時段，站內收件匣保底；推播不是送達保證。
## 上架
EAS dev/preview/prod profile；TestFlight、Play internal testing；簽章金鑰保管；隱私標籤、資料安全表、帳號刪除、訂閱條款、恢復購買。最新政策與抽成上架前查證。Widget、Siri、完整 Web 均延後。
