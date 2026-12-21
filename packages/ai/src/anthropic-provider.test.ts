import { describe, expect, it } from "vitest";
import { PaymentItem, EventItem, ChecklistItem, WarningCode } from "@famigo/contracts";
import { AnthropicProvider, EXTRACTION_JSON_SCHEMA } from "./anthropic-provider";

const okJson = JSON.stringify({ schemaVersion: "1", items: [], warnings: [{ code: "NO_ACTIONABLE_ITEMS", message: "無事項" }] });

function fakeClient(response: Record<string, unknown>) {
  const calls: any[] = [];
  return {
    calls,
    messages: {
      create: async (params: any) => {
        calls.push(params);
        return {
          content: [{ type: "thinking", thinking: "" }, { type: "text", text: okJson }],
          stop_reason: "end_turn",
          stop_details: null,
          model: "claude-haiku-5-5",
          usage: { input_tokens: 900, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 700 },
          ...response,
        };
      },
    },
  };
}

describe("AnthropicProvider (claude-haiku-5-5)", () => {
  it("sends a structured-output request with the documented settings", async () => {
    const c = fakeClient({});
    const p = new AnthropicProvider({ client: c as any });
    const r = await p.extract({ text: "示範通知", referenceDate: "2026-12-21" });
    const req = c.calls[0];
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.output_config.effort).toBe("low");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.output_config.format.schema).toEqual(EXTRACTION_JSON_SCHEMA);
    // Haiku 5.5: 不可送 budget_tokens、sampling 參數、prefill、fallbacks
    expect(req.thinking).toBeUndefined();
    expect(req.temperature).toBeUndefined();
    expect(req.fallbacks).toBeUndefined();
    expect(req.messages.at(-1).role).toBe("user");
    // 固定 system prompt 放快取；文件內容只在 user 資料區塊
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(req.messages[0].content).toContain("<document>");
    expect(r.raw).toBe(okJson);
    expect(r.model).toBe("claude-haiku-5-5");
    expect(r.usage).toEqual({ inputTokens: 900, outputTokens: 300, cacheCreationInputTokens: 0, cacheReadInputTokens: 700 });
    expect(r.error).toBeUndefined();
  });

  it("reports a refusal without reading content", async () => {
    const c = fakeClient({ stop_reason: "refusal", stop_details: { type: "refusal", category: "general_harms", explanation: "x" }, content: [] });
    const r = await new AnthropicProvider({ client: c as any }).extract({ text: "x", referenceDate: "2026-12-21" });
    expect(r.error).toBe("REFUSAL");
    expect(r.raw).toBe("");
    expect(r.stopReason).toBe("refusal");
  });

  it("reports truncation when max_tokens is hit", async () => {
    const c = fakeClient({ stop_reason: "max_tokens", content: [{ type: "text", text: '{"schemaVersion":"1","ite' }] });
    const r = await new AnthropicProvider({ client: c as any }).extract({ text: "x", referenceDate: "2026-12-21" });
    expect(r.error).toBe("TRUNCATED");
  });

  it("never mixes a type array with enum (API 400: enum value does not match declared type)", () => {
    const walk = (n: any): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n.type) && n.enum) throw new Error(`type array + enum: ${JSON.stringify(n)}`);
      Object.values(n).forEach(walk);
    };
    expect(() => walk(EXTRACTION_JSON_SCHEMA)).not.toThrow();
  });

  it("JSON schema stays in sync with the Zod contract (no drift)", () => {
    const variants = EXTRACTION_JSON_SCHEMA.properties.items.items.anyOf;
    const zodKeys = [PaymentItem, EventItem, ChecklistItem].map((s) => Object.keys(s.shape).sort());
    const jsonKeys = variants.map((v: any) => Object.keys(v.properties).sort());
    expect(jsonKeys).toEqual(zodKeys);
    for (const v of variants as readonly any[]) {
      expect(v.additionalProperties).toBe(false);
      expect([...v.required].sort()).toEqual(Object.keys(v.properties).sort());
    }
    const codes = (EXTRACTION_JSON_SCHEMA.properties.warnings.items.properties.code as { enum: readonly string[] }).enum;
    expect([...codes].sort()).toEqual([...WarningCode.options].sort());
  });
});
