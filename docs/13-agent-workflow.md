# 主動式 AI Agent 規格
AI 只負責擷取與建議；規則引擎負責分派、時間衝突、提醒、逾期與摘要。事件驅動而非常駐 LLM。
```mermaid
stateDiagram-v2
 [*] --> Draft
 Draft --> Confirmed: 成人確認
 Draft --> Cancelled
 Confirmed --> Assigned
 Assigned --> InProgress
 InProgress --> Completed
 Assigned --> Overdue: 到期未完成
 Overdue --> Completed
 Confirmed --> Cancelled
```
事件 document.uploaded、analysis.completed、draft.confirmed、task.assigned、task.updated、task.completed、reminder.due、membership.revoked。Outbox 與資料更新同交易；consumer 以 eventId 冪等；通知前重新查狀態及權限。逾期不是完成證據；使用者手動確認完成。
## 遺漏偵測
原文有繳費但無截止日→待確認；活動有準備清單但未勾選→提醒；時間重疊→規則警示。推測事項以 suggestion 標記、顯示原因，不自動新增或分派。每日摘要 SQL+模板；只有複雜擷取才呼叫模型。
## 長期記憶
P2：只檢索有權限的已確認歷史；來源、日期、刪除連動；不把全戶歷史傳入模型，不跨戶向量搜尋。
