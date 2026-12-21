import Anthropic from "@anthropic-ai/sdk";
import { buildExtractionPrompt, PROMPT_VERSION, type PromptInput } from "./prompt";
import type { ExtractionProvider, ProviderResult } from "./provider";

/**
 * Claude 擷取 adapter：只在 server/worker 使用，不可打包進 App（docs/04）。
 *
 * - 模型 claude-haiku-5-5：思考為 adaptive 且預設開啟；不送 budget_tokens、temperature、prefill、fallbacks
 *   （Haiku 5.5 會對這些回 400，也沒有伺服器端 fallback）。
 * - effort 明確設為 low（Haiku 5.5 預設 medium）；擷取工作先以 low 量測，品質不足再調高。
 * - 結構化輸出 output_config.format 保證 JSON 形狀；語意檢查（依據、日期、金額）仍由 core.guardExtraction 負責。
 * - 固定 system prompt 加 cache_control，重複呼叫時以 0.1x 計費讀取。
 */

const nullable = (type: "string" | "integer") => ({ type: [type, "null"] });
const str = { type: "string" };
const common = {
  title: str,
  evidence: str,
  needsReview: { type: "boolean" },
  missingFields: { type: "array", items: str },
};
const variant = (type: string, props: Record<string, unknown>) => {
  const properties = { type: { type: "string", enum: [type] }, ...common, ...props };
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
};

export const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  properties: {
    schemaVersion: { type: "string", enum: ["1"] },
    items: {
      type: "array",
      items: {
        anyOf: [
          variant("payment", {
            dueDate: nullable("string"),
            amountMinor: nullable("integer"),
            currency: { anyOf: [{ type: "string", enum: ["TWD"] }, { type: "null" }] },
          }),
          variant("event", { startAt: nullable("string"), endAt: nullable("string"), allDayDate: nullable("string") }),
          variant("checklist", { dueDate: nullable("string"), entries: { type: "array", items: str } }),
        ],
      },
    },
    warnings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          code: {
            type: "string",
            enum: [
              "MISSING_YEAR",
              "ROC_YEAR_CONVERTED",
              "RELATIVE_DATE",
              "WEEKDAY_MISMATCH",
              "AMBIGUOUS_DATE",
              "UNGROUNDED_VALUE",
              "INSTRUCTION_IGNORED",
              "LOW_QUALITY_INPUT",
              "NO_ACTIONABLE_ITEMS",
            ],
          },
          message: str,
          evidence: str,
        },
        required: ["code", "message"],
        additionalProperties: false,
      },
    },
  },
  required: ["schemaVersion", "items", "warnings"],
  additionalProperties: false,
} as const;

type MessagesClient = {
  messages: { create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message> };
};

export interface AnthropicProviderOptions {
  /** 預設 new Anthropic()：依序讀 ANTHROPIC_API_KEY、ANTHROPIC_AUTH_TOKEN、`ant auth login` profile */
  client?: MessagesClient;
  model?: string;
  effort?: "low" | "medium" | "high";
  /** 含思考 token。docs/06 的 2000 是「可見輸出」上限；思考也算在 max_tokens 內，所以預留空間 */
  maxTokens?: number;
}

export class AnthropicProvider implements ExtractionProvider {
  readonly id: string;
  private client: MessagesClient;
  private model: string;
  private effort: "low" | "medium" | "high";
  private maxTokens: number;

  constructor(opts: AnthropicProviderOptions = {}) {
    this.client = opts.client ?? new Anthropic();
    this.model = opts.model ?? "claude-haiku-5-5";
    this.effort = opts.effort ?? "low";
    this.maxTokens = opts.maxTokens ?? 8000;
    this.id = `anthropic:${this.model}:${this.effort}:${PROMPT_VERSION}`;
  }

  async extract(input: PromptInput & { sampleId?: string }): Promise<ProviderResult> {
    const prompt = buildExtractionPrompt(input);
    const started = Date.now();
    const res = await this.client.messages.create({
      model: this.model,
      max_tokens: this.maxTokens,
      system: [{ type: "text", text: prompt.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: prompt.user }],
      output_config: {
        effort: this.effort,
        format: { type: "json_schema", schema: EXTRACTION_JSON_SCHEMA as unknown as Record<string, unknown> },
      },
    });
    const latencyMs = Date.now() - started;
    const u = res.usage;
    const usage = {
      inputTokens: u.input_tokens,
      outputTokens: u.output_tokens,
      cacheCreationInputTokens: u.cache_creation_input_tokens ?? 0,
      cacheReadInputTokens: u.cache_read_input_tokens ?? 0,
    };
    const base = { model: res.model, latencyMs, usage, stopReason: res.stop_reason ?? undefined };

    // 先看 stop_reason 再讀 content
    if (res.stop_reason === "refusal") return { ...base, raw: "", error: "REFUSAL" };
    const text = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (res.stop_reason === "max_tokens") return { ...base, raw: text, error: "TRUNCATED" };
    return { ...base, raw: text };
  }
}
