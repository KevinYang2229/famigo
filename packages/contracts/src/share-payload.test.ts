import { describe, expect, it } from "vitest";
import { extractMyNotice } from "./poc-client";
import { PocExtractRequest } from "./poc-extract";
import { classifyShare, shareTypeLog, toPocInput, type SharedInput } from "./share-payload";

const img = (over: Partial<NonNullable<SharedInput["files"]>[number]> = {}) => ({
  path: "file:///tmp/a.jpg",
  mimeType: "image/jpeg",
  size: 500_000,
  ...over,
});

describe("classifyShare (計畫 B：分享進 Famigo)", () => {
  it("takes plain text as a text notice", () => {
    expect(classifyShare({ text: "  示範幼兒園：明天上午9點家長會  " })).toEqual({ kind: "text", text: "示範幼兒園：明天上午9點家長會" });
  });

  it("keeps a link that comes with text, and treats a bare link as text too", () => {
    expect(classifyShare({ text: "繳費說明 https://example.test/pay", webUrl: "https://example.test/pay" })).toEqual({
      kind: "text",
      text: "繳費說明 https://example.test/pay",
    });
    expect(classifyShare({ text: null, webUrl: "https://example.test/x" })).toEqual({ kind: "text", text: "https://example.test/x" });
  });

  it("prefers one supported photo over text (photo notices carry the content)", () => {
    expect(classifyShare({ text: "看一下", files: [img()] })).toEqual({ kind: "image", path: "file:///tmp/a.jpg", mimeType: "image/jpeg", mustConvert: false, mustShrink: false });
  });

  it("asks to convert HEIC and to shrink photos over the 3 MB limit", () => {
    expect(classifyShare({ files: [img({ mimeType: "image/heic", size: 4_000_000 })] })).toMatchObject({ kind: "image", mustConvert: true, mustShrink: true });
  });

  it("rejects files that are not photos, and empty shares", () => {
    expect(classifyShare({ files: [{ path: "file:///a.pdf", mimeType: "application/pdf", size: 1000 }] })).toEqual({ kind: "unsupported", reason: "file_type" });
    expect(classifyShare({ text: "   " })).toEqual({ kind: "unsupported", reason: "empty" });
    expect(classifyShare({})).toEqual({ kind: "unsupported", reason: "empty" });
  });

  it("cuts text to the 20000-character limit and says so", () => {
    const r = classifyShare({ text: "字".repeat(20005) });
    expect(r).toMatchObject({ kind: "text", truncated: true });
    expect(r.kind === "text" && r.text.length).toBe(20000);
  });
});

describe("shareTypeLog (只記類型，不記內容)", () => {
  it("records kinds and MIME types without any text, path or file name", () => {
    const log = shareTypeLog({ text: "孩子姓名 王小明", webUrl: null, files: [img({ fileName: "王小明.jpg" })] }, "jp.naver.line");
    expect(log).toEqual({ hasText: true, hasUrl: false, mimeTypes: ["image/jpeg"], fileCount: 1, sourceApp: "jp.naver.line" });
    expect(JSON.stringify(log)).not.toMatch(/王小明|file:\/\//);
  });
});

describe("toPocInput (分享內容 → 既有 PoC 請求)", () => {
  const common = { referenceDate: "2026-12-22", consentVersion: "poc-consent-1" as const };
  it("builds a text request the server contract accepts", () => {
    const input = toPocInput({ kind: "text", text: "示範幼兒園：明天上午9點家長會" });
    expect(PocExtractRequest.parse({ ...input, ...common })).toMatchObject({ kind: "text" });
  });
  it("needs the re-encoded JPEG for photos and never sends the local path", () => {
    const share = { kind: "image" as const, path: "file:///private/x.heic", mimeType: "image/heic", mustConvert: true, mustShrink: false };
    expect(() => toPocInput(share)).toThrow("PHOTO_NOT_PREPARED");
    const input = toPocInput(share, "/9j/4AAQ");
    expect(input).toEqual({ kind: "image", imageBase64: "/9j/4AAQ", mediaType: "image/jpeg" });
    expect(PocExtractRequest.parse({ ...input, ...common }).kind).toBe("image");
  });
});

describe("extractMyNotice endpoint (App 用完整網址)", () => {
  it("posts to the given endpoint", async () => {
    let url = "";
    const fake = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ code: "X", message: "m" }), { status: 503 });
    }) as unknown as typeof fetch;
    const r = await extractMyNotice({ invite: "abcdef", input: { kind: "text", text: "x" }, referenceDate: "2026-12-22" }, fake, "https://famigo-demo.vercel.app/api/poc/extract");
    expect(url).toBe("https://famigo-demo.vercel.app/api/poc/extract");
    expect(r).toEqual({ ok: false, message: "m" });
  });
});
