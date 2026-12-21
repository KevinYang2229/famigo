import { describe, expect, it } from "vitest";
import { CLAUDE_HAIKU_5_5, claudeCostUsd, claudeCostNtd } from "./claude-pricing";

describe("Claude Haiku 5.5 pricing", () => {
  it("uses the ≤100K rate card: $0.10 / $0.50 per MTok", () => {
    expect(claudeCostUsd({ inputTokens: 100_000, outputTokens: 0 }, CLAUDE_HAIKU_5_5)).toBeCloseTo(0.01, 10);
    expect(claudeCostUsd({ inputTokens: 0, outputTokens: 1_000_000 }, CLAUDE_HAIKU_5_5)).toBeCloseTo(0.5, 10);
    expect(claudeCostUsd({ inputTokens: 3000, outputTokens: 800 }, CLAUDE_HAIKU_5_5)).toBeCloseTo(0.0007, 10);
  });

  it("switches to the long-prompt card ($0.50 / $2.50) when the prompt exceeds 100K tokens", () => {
    expect(claudeCostUsd({ inputTokens: 100_001, outputTokens: 1_000 }, CLAUDE_HAIKU_5_5)).toBeCloseTo(
      (100_001 * 0.5 + 1_000 * 2.5) / 1e6,
      10,
    );
  });

  it("counts cache writes at 1.25x and cache reads at 0.1x of input, and includes them in prompt length", () => {
    const usd = claudeCostUsd(
      { inputTokens: 200, outputTokens: 0, cacheCreationInputTokens: 1000, cacheReadInputTokens: 0 },
      CLAUDE_HAIKU_5_5,
    );
    expect(usd).toBeCloseTo((200 * 0.1 + 1000 * 0.1 * 1.25) / 1e6, 12);
    const read = claudeCostUsd({ inputTokens: 200, outputTokens: 0, cacheReadInputTokens: 1000 }, CLAUDE_HAIKU_5_5);
    expect(read).toBeCloseTo((200 * 0.1 + 1000 * 0.1 * 0.1) / 1e6, 12);
  });

  it("converts to NTD and stays well under the NT$0.10 gate for a typical notice", () => {
    expect(claudeCostNtd({ inputTokens: 3000, outputTokens: 800 }, CLAUDE_HAIKU_5_5, 32.5)).toBeCloseTo(0.02275, 6);
  });

  it("records where the price came from", () => {
    expect(CLAUDE_HAIKU_5_5.model).toBe("claude-haiku-5-5");
    expect(CLAUDE_HAIKU_5_5.source).toMatch(/2026/);
  });
});
