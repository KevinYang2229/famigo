# API 與資料模型
## 資料表（所有 ID UUID；時間 timestamptz）
| 表 | 主要欄位與限制 |
|---|---|
| profiles | user_id PK, display_name, timezone |
| households | id, owner_id, name, created_at |
| memberships | household_id, user_id, role, status；unique(household_id,user_id) |
| invitations | household_id, token_hash, expires_at, consumed_at, invited_email |
| documents | id, household_id, uploader_id, storage_key, sha256, mime, size, visibility, expires_at |
| analysis_jobs | id, document_id, household_id, status, attempts, prompt_version, model, error_code |
| drafts | id, job_id, schema_version, payload_json, confirmed_at |
| items | id, household_id, creator_id, assignee_id, type, title, due_at, start_at, end_at, all_day_date, amount_minor, currency, status, source_draft_id |
| checklist_entries | id, item_id, label, completed_at |
| reminders | id, item_id, recipient_id, scheduled_at, status, dedupe_key unique |
| push_subscriptions | user_id, endpoint, encrypted_keys, revoked_at |
| usage_ledger | household_id, job_id, period, reserved_units, billed_units, input_tokens, output_tokens, cost_usd, price_version |
| subscriptions | household_id, plan, provider_ref, status, period_end |
| audit_events | household_id, actor_id, action, target_id, created_at |
## API v1
| 方法與路徑 | 請求 / 回應 |
|---|---|
| POST /households | name → household |
| POST /households/:id/invitations | email → invite URL |
| POST /invitations/accept | token → membership |
| POST /documents/upload-url | householdId,mime,size,sha256 → documentId,url |
| POST /documents/:id/analyze | idempotency key → 202 jobId |
| GET /jobs/:id | status, draft, errorCode |
| POST /drafts/:id/confirm | editedItems, idempotency key → itemIds |
| GET /items | householdId, status, cursor → items,nextCursor |
| POST /items | validated item → item |
| PATCH /items/:id | version, changed fields → item |
| DELETE /items/:id | 204 |
| POST /push/subscriptions | endpoint,keys → 201 |
| GET /usage | plan,used,reserved,limit,resetAt |
| DELETE /documents/:id | 202 deletion job |
| DELETE /account | 202 deletion job |
## 契約
Bearer JWT；後端驗證簽章、issuer、audience、expiry。每次操作驗證 membership 與資源 household_id；不可相信 client 傳入的 role。錯誤格式 {code,message,requestId}；400 schema、401 未登入、403 無權、404 不存在或跨租戶、409 版本衝突、413 超限、429 額度/頻率、503 暫時不可用。
確認操作與 quota reservation 以 DB transaction / RPC 實作。Queue 採至少一次投遞，jobId 作冪等鍵。索引 items(household_id,due_at)、reminders(status,scheduled_at)、jobs(status,created_at)。外鍵與 RLS 測試須先於 UI 上線。


## v0.2 增補（優先於舊 Web push 契約）
device_tokens(id,user_id,platform,token,revoked_at)、outbox(event_id,type,payload,status)、suggestions(id,household_id,item_id,reason,status)、notification_inbox(id,user_id,item_id,read_at)、subscription_events(provider,event_id unique,received_at)。items 增 version、completed_at、completed_by。POST /devices、DELETE /devices/:id、GET /inbox、POST /suggestions/:id/accept、POST /billing/webhooks/:provider、GET /entitlements；Webhook 不使用 client JWT，改驗證供應商簽章。所有寫入檢查家庭權限。
