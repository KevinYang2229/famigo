import { describe, expect, it, vi } from "vitest";
import { POC_CONSENT_VERSION, PocExtractResponse, ApiErrorSchema } from "@famigo/contracts";
import { handlePocExtract, type PocDeps } from "./handler";

const SRC = "示範國小通知：午餐費600元，請於2027年1月15日前繳交。";
const goodRaw = {
  schemaVersion: "1",
  warnings: [],
  items: [{ type: "payment", title: "午餐費", dueDate: "2027-01-15", amountMinor: 60000, currency: "TWD", evidence: "午餐費600元，請於2027年1月15日前繳交", needsReview: false, missingFields: [] }],
};
const usage = { inputTokens: 1000, outputTokens: 500 };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");

function deps(over: Partial<PocDeps> = {}) {
  const logs: Record<string, unknown>[] = [];
  const d: PocDeps = {
    inviteCodes: new Set(["family-a", "family-b"]),
    extractText: vi.fn(async () => ({ raw: goodRaw, model: "fake", latencyMs: 5, usage })),
    extractImage: vi.fn(async () => ({ raw: goodRaw, model: "fake", latencyMs: 9, usage, sourceText: SRC, quality: "ok" as const })),
    costNtd: () => 0.01,
    log: (e) => logs.push({ ...e }),
    newRequestId: () => "req_test",
    timeoutMs: 1000,
    dailyLimit: 3,
    counter: new Map(),
    today: () => "2026-12-21",
    ...over,
  };
  return { d, logs };
}
const textBody = { kind: "text", text: SRC, referenceDate: "2026-12-21", consentVersion: POC_CONSENT_VERSION };
const imageBody = { kind: "image", imageBase64: JPEG, mediaType: "image/jpeg", referenceDate: "2026-12-21", consentVersion: POC_CONSENT_VERSION };
const call = (body: unknown, d: PocDeps, invite: string | null = "family-a") =>
  handlePocExtract({ headers: invite ? { "x-famigo-invite": invite } : {}, body }, d);

describe("handlePocExtract（計畫 A）", () => {
  it("returns the guarded result for text", async () => {
    const { d } = deps();
    const r = await call(textBody, d);
    expect(r.status).toBe(200);
    const body = PocExtractResponse.parse(r.body);
    expect(body.result.items).toHaveLength(1);
    expect(body.usage.costNtd).toBe(0.01);
    expect(body.requestId).toBe("req_test");
  });

  it("guards image results against the OCR transcript and returns quality", async () => {
    const { d } = deps();
    const r = await call(imageBody, d);
    expect(r.status).toBe(200);
    const body = PocExtractResponse.parse(r.body);
    expect(body.quality).toBe("ok");
    expect(body.sourceText).toBe(SRC);
    expect(body.result.items).toHaveLength(1);
    expect(d.extractImage).toHaveBeenCalledWith(expect.objectContaining({ mediaType: "image/jpeg", referenceDate: "2026-12-21" }));
  });

  it.each([
    [null, 401, "UNAUTHENTICATED"],
    ["wrong-code", 403, "FORBIDDEN"],
  ])("rejects invite %s with %i", async (invite, status, code) => {
    const { d } = deps();
    const r = await call(textBody, d, invite);
    expect(r.status).toBe(status);
    expect(ApiErrorSchema.parse(r.body).code).toBe(code);
    expect(d.extractText).not.toHaveBeenCalled();
  });

  it("requires consent and a valid body (400) before calling the AI", async () => {
    const { d } = deps();
    expect((await call({ ...textBody, consentVersion: undefined }, d)).status).toBe(400);
    expect((await call("not json", d)).status).toBe(400);
    expect((await call({ kind: "pdf" }, d)).status).toBe(400);
    expect(d.extractText).not.toHaveBeenCalled();
  });

  it("returns 413 for oversized text", async () => {
    const { d } = deps();
    const r = await call({ ...textBody, text: "字".repeat(20001) }, d);
    expect(r.status).toBe(413);
    expect(ApiErrorSchema.parse(r.body).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("rejects an image whose bytes do not match its media type", async () => {
    const { d } = deps();
    expect((await call({ ...imageBody, imageBase64: PNG }, d)).status).toBe(400);
    expect((await call({ ...imageBody, imageBase64: Buffer.from("<svg>").toString("base64") }, d)).status).toBe(400);
    expect((await call({ ...imageBody, imageBase64: PNG, mediaType: "image/png" }, d)).status).toBe(200);
    expect(d.extractImage).toHaveBeenCalledTimes(1);
  });

  it("limits each invite code per day (429) and counts codes separately", async () => {
    const { d } = deps();
    for (let i = 0; i < 3; i++) expect((await call(textBody, d)).status).toBe(200);
    const r = await call(textBody, d);
    expect(r.status).toBe(429);
    expect(ApiErrorSchema.parse(r.body).code).toBe("RATE_LIMITED");
    expect((await call(textBody, d, "family-b")).status).toBe(200);
    d.today = () => "2026-12-22";
    expect((await call(textBody, d)).status).toBe(200);
  });

  it("returns 503 when the AI times out, fails, refuses or returns invalid output", async () => {
    const slow = deps({ extractText: () => new Promise((res) => setTimeout(() => res({ raw: goodRaw, model: "x", latencyMs: 0 }), 50)), timeoutMs: 10 });
    expect((await call(textBody, slow.d)).status).toBe(503);
    const failing = deps({ extractText: async () => { throw new Error("network"); } });
    expect((await call(textBody, failing.d)).status).toBe(503);
    const refused = deps({ extractText: async () => ({ raw: "", model: "x", latencyMs: 1, error: "REFUSAL" as const }) });
    expect((await call(textBody, refused.d)).status).toBe(503);
    const bad = deps({ extractText: async () => ({ raw: "{oops", model: "x", latencyMs: 1 }) });
    const r = await call(textBody, bad.d);
    expect(r.status).toBe(503);
    expect(ApiErrorSchema.parse(r.body).requestId).toBe("req_test");
  });

  it("drops all items for a suspected scam", async () => {
    const scam = "【示範銀行】您的帳戶異常，請於今日內點擊 https://example.test/v 輸入卡號與密碼，否則停用。";
    const raw = { schemaVersion: "1", warnings: [], items: [{ type: "payment", title: "驗證", dueDate: null, amountMinor: null, currency: null, evidence: "請於今日內點擊 https://example.test/v 輸入卡號與密碼", needsReview: true, missingFields: [] }] };
    const { d } = deps({ extractText: async () => ({ raw, model: "x", latencyMs: 1, usage }) });
    const r = await call({ ...textBody, text: scam }, d);
    const body = PocExtractResponse.parse(r.body);
    expect(body.result.items).toHaveLength(0);
    expect(body.result.warnings.map((w) => w.code)).toContain("SUSPICIOUS_MESSAGE");
  });

  it("never logs the source text, OCR text or invite code, and never returns the image", async () => {
    const { d, logs } = deps();
    const r1 = await call(textBody, d);
    const r2 = await call(imageBody, d);
    await call(textBody, d, "wrong-code");
    const dump = JSON.stringify(logs) + JSON.stringify(r1.body) + JSON.stringify(r2.body);
    expect(JSON.stringify(logs)).not.toContain("午餐費");
    expect(JSON.stringify(logs)).not.toContain("family-a");
    expect(JSON.stringify(logs)).not.toContain("wrong-code");
    expect(dump).not.toContain(JPEG);
    expect(logs[0]).toMatchObject({ requestId: "req_test", kind: "text", status: 200 });
    expect(Object.keys(logs[0]!).sort()).toEqual(["chars", "costNtd", "errorCode", "kind", "latencyMs", "requestId", "status"].sort());
  });

  it("fills 今天 from the request's receipt date (D-12)", async () => {
    const text = "今天下午4:30要接小孩下課。";
    const raw = { schemaVersion: "1", warnings: [], items: [{ type: "event", title: "接小孩", startAt: null, endAt: null, allDayDate: null, evidence: "今天下午4:30要接小孩下課", needsReview: true, missingFields: ["startAt"] }] };
    const { d } = deps({ extractText: async () => ({ raw, model: "x", latencyMs: 1, usage }) });
    const r = await call({ ...textBody, text, referenceDate: "2026-12-22" }, d);
    const body = PocExtractResponse.parse(r.body);
    expect((body.result.items[0] as { startAt: string }).startAt).toBe("2026-12-22T16:30:00+08:00");
  });
});
