import { describe, expect, it } from "vitest";
import {
  MAX_POC_IMAGE_BYTES,
  MAX_POC_TEXT_CHARS,
  POC_CONSENT_VERSION,
  PocExtractRequest,
  PocExtractResponse,
} from "./poc-extract";

const text = { kind: "text", text: "示範國小通知：午餐費600元，請於2027年1月15日前繳交。", referenceDate: "2026-12-21", consentVersion: POC_CONSENT_VERSION };
const image = { kind: "image", imageBase64: "/9j/4AAQSkZJRg==", mediaType: "image/jpeg", referenceDate: "2026-12-21", consentVersion: POC_CONSENT_VERSION };

describe("PocExtractRequest（計畫 A，暫時性 PoC，非 API v1）", () => {
  it("accepts a text request and an image request", () => {
    expect(PocExtractRequest.parse(text)).toEqual(text);
    expect(PocExtractRequest.parse(image)).toEqual(image);
  });
  it("requires the current consent version", () => {
    expect(PocExtractRequest.safeParse({ ...text, consentVersion: undefined }).success).toBe(false);
    expect(PocExtractRequest.safeParse({ ...text, consentVersion: "old" }).success).toBe(false);
  });
  it("rejects extra fields, empty text and a bad date", () => {
    expect(PocExtractRequest.safeParse({ ...text, extra: 1 }).success).toBe(false);
    expect(PocExtractRequest.safeParse({ ...text, text: "   " }).success).toBe(false);
    expect(PocExtractRequest.safeParse({ ...text, referenceDate: "2026-02-30" }).success).toBe(false);
  });
  it("only accepts JPEG, PNG or WebP images (no PDF in the PoC)", () => {
    expect(PocExtractRequest.safeParse({ ...image, mediaType: "application/pdf" }).success).toBe(false);
    expect(PocExtractRequest.safeParse({ ...image, mediaType: "image/heic" }).success).toBe(false);
    expect(PocExtractRequest.safeParse({ ...image, imageBase64: "not base64!" }).success).toBe(false);
  });
  it("enforces size limits", () => {
    expect(PocExtractRequest.safeParse({ ...text, text: "字".repeat(MAX_POC_TEXT_CHARS + 1) }).success).toBe(false);
    const tooBig = "A".repeat(Math.ceil((MAX_POC_IMAGE_BYTES + 3) / 3) * 4);
    expect(PocExtractRequest.safeParse({ ...image, imageBase64: tooBig }).success).toBe(false);
    expect(MAX_POC_IMAGE_BYTES).toBeLessThanOrEqual(3 * 1024 * 1024); // base64 後仍低於 Vercel 4.5MB 請求上限
  });
});

describe("PocExtractResponse", () => {
  it("carries the guarded result, issue codes, cost and request id", () => {
    const ok = {
      result: { schemaVersion: "1", items: [], warnings: [{ code: "NO_ACTIONABLE_ITEMS", message: "沒有事項" }] },
      issues: [{ code: "UNGROUNDED_VALUE", field: "dueDate" }],
      quality: "ok",
      usage: { costNtd: 0.009 },
      requestId: "req_1",
    };
    expect(PocExtractResponse.parse(ok)).toEqual(ok);
    expect(PocExtractResponse.safeParse({ ...ok, transcript: "原文" }).success).toBe(false);
    // 照片：OCR 讀出的文字回給上傳者本人，用來在原文上標示依據
    expect(PocExtractResponse.safeParse({ ...ok, sourceText: "示範國小通知" }).success).toBe(true);
  });
});
