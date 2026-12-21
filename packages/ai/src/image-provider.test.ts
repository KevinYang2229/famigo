import { describe, expect, it } from "vitest";
import { AnthropicImageProvider } from "./image-provider";

const extraction = JSON.stringify({ schemaVersion: "1", items: [], warnings: [] });

function fakeClient(ocr: Record<string, unknown> = {}) {
  const calls: any[] = [];
  let n = 0;
  return {
    calls,
    messages: {
      create: async (params: any) => {
        calls.push(params);
        n += 1;
        const usage = { input_tokens: 100 * n, output_tokens: 10 * n, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
        if (n === 1)
          return { content: [{ type: "text", text: JSON.stringify({ transcript: "示範通知：午餐費600元", quality: "ok" }) }], stop_reason: "end_turn", model: "claude-haiku-5-5", usage, ...ocr };
        return { content: [{ type: "text", text: extraction }], stop_reason: "end_turn", model: "claude-haiku-5-5", usage };
      },
    },
  };
}

describe("AnthropicImageProvider (OCR first → 文字擷取)", () => {
  it("transcribes the image, then extracts from the transcript", async () => {
    const c = fakeClient();
    const r = await new AnthropicImageProvider({ client: c as any }).extractImage({
      image: Buffer.from("png"),
      mediaType: "image/png",
      referenceDate: "2026-12-21",
    });
    expect(c.calls).toHaveLength(2);
    const ocrReq = c.calls[0];
    expect(ocrReq.model).toBe("claude-haiku-5-5");
    expect(ocrReq.messages[0].content[0].type).toBe("image");
    expect(ocrReq.messages[0].content[0].source.media_type).toBe("image/png");
    expect(ocrReq.output_config.format.type).toBe("json_schema");
    expect(c.calls[1].messages[0].content).toContain("示範通知：午餐費600元");
    expect(r.sourceText).toBe("示範通知：午餐費600元");
    expect(r.quality).toBe("ok");
    expect(r.raw).toBe(extraction);
    // 兩次呼叫的用量相加
    expect(r.usage).toEqual({ inputTokens: 300, outputTokens: 30, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 });
    expect(r.ocrUsage?.inputTokens).toBe(100);
  });

  it("stops after OCR refusal without a second call", async () => {
    const c = fakeClient({ stop_reason: "refusal", content: [] });
    const r = await new AnthropicImageProvider({ client: c as any }).extractImage({ image: Buffer.from("x"), mediaType: "image/png", referenceDate: "2026-12-21" });
    expect(c.calls).toHaveLength(1);
    expect(r.error).toBe("REFUSAL");
  });

  it("rejects unsupported media types and oversized images", async () => {
    const p = new AnthropicImageProvider({ client: fakeClient() as any });
    await expect(p.extractImage({ image: Buffer.from("x"), mediaType: "image/gif" as any, referenceDate: "2026-12-21" })).rejects.toThrow(/UNSUPPORTED_MEDIA_TYPE/);
    await expect(p.extractImage({ image: Buffer.alloc(10 * 1024 * 1024 + 1), mediaType: "image/png", referenceDate: "2026-12-21" })).rejects.toThrow(/PAYLOAD_TOO_LARGE/);
  });
});

describe("PDF input", () => {
  const pdf = (body: string) => Buffer.from(`%PDF-1.7\n${body}\n%%EOF`);
  it("sends a PDF as a document block", async () => {
    const c = fakeClient();
    await new AnthropicImageProvider({ client: c as any }).extractImage({
      image: pdf("1 0 obj << /Type /Page >> endobj"),
      mediaType: "application/pdf",
      referenceDate: "2026-12-21",
    });
    expect(c.calls[0].messages[0].content[0]).toMatchObject({ type: "document", source: { media_type: "application/pdf" } });
  });
  it("rejects encrypted PDFs and PDFs over 5 pages", async () => {
    const p = new AnthropicImageProvider({ client: fakeClient() as any });
    await expect(p.extractImage({ image: pdf("trailer << /Encrypt 5 0 R >>"), mediaType: "application/pdf", referenceDate: "2026-12-21" })).rejects.toThrow(/PDF_ENCRYPTED/);
    const six = Array.from({ length: 6 }, (_, i) => `${i} 0 obj << /Type /Page >> endobj`).join("\n");
    await expect(p.extractImage({ image: pdf(six), mediaType: "application/pdf", referenceDate: "2026-12-21" })).rejects.toThrow(/PDF_TOO_MANY_PAGES/);
  });
});
