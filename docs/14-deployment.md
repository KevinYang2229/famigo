# 部署與營運 Runbook
環境 dev/staging/prod 分離 DB、bucket、queue、OAuth、AI key、通知憑證。PR lint/typecheck/unit/RLS/E2E；staging migration 與真機 smoke test；人工批准 prod。DB expand/contract，App API 保持至少前一版相容；回滾 Worker 及停用 feature flag，已發佈 App 不假設能立即回滾。
監控 requestId、queue lag、AI cost、錯誤率、通知回執、訂閱對帳；日誌不含原文。成本達80%告警、100%暫停新 AI 分析，手動任務仍可用。事故：停用受影響功能、撤銷金鑰、保留最小稽核、確認影響範圍、依適用法規通知、復盤。備份還原演練後才能宣稱 RPO/RTO 達標。
