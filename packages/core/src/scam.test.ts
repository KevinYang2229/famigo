import { describe, expect, it } from "vitest";
import { looksSuspicious, scamReasons, scamSignals } from "./scam";

// 改寫自使用者提供的真實詐騙：品牌改為示範、LINE ID 改為假值
const APPLE_LIKE =
  "請於 2026/12/21 23:59 前聯繫示範支援中心客服，避免帳號遭系統暫時凍結。項目：示範禮物卡 3,000 元（35 張）。示範支援官方客服 LINE\nID：@000demo0";

describe("scamSignals", () => {
  it("names each suspicious feature with the words that triggered it", () => {
    const kinds = scamSignals(APPLE_LIKE).map((s) => s.kind);
    expect(kinds).toEqual(expect.arrayContaining(["contact", "giftCard", "threat"]));
    for (const s of scamSignals(APPLE_LIKE)) expect(APPLE_LIKE.replace(/\s/g, "")).toContain(s.match.replace(/\s/g, ""));
  });

  it("only says 'asks you to enter' when the message actually asks for it", () => {
    const mention = scamSignals("帳號密碼可能已外洩，請立即聯絡客服。").find((s) => s.kind === "credential");
    expect(mention?.label).toBe("提到密碼、卡號等敏感資料");
    const ask = scamSignals("請點擊連結輸入卡號與密碼。").find((s) => s.kind === "credential");
    expect(ask?.label).toBe("要你輸入或回覆密碼、卡號或驗證碼");
  });

  it("does not report a password warning that tells you NOT to share it", () => {
    expect(scamSignals("本行不會要求您提供卡號或密碼，請勿告知他人。").map((s) => s.kind)).not.toContain("credential");
  });
});

describe("scamReasons", () => {
  it("explains in plain words why a flagged message is suspicious", () => {
    const r = scamReasons(APPLE_LIKE);
    expect(r.map((x) => x.label)).toEqual(
      expect.arrayContaining(["要你加 LINE 或聯絡非官方客服", "要你購買禮物卡或遊戲點數", "用凍結、停用等後果威脅"]),
    );
  });

  it("gives no reasons for a message that is not suspicious", () => {
    // 正規帳單也可能有連結或「逾期」：單一特徵不算可疑，也不列原因
    expect(scamReasons("示範電力：電費1,283元，繳費期限116/1/5，可至 https://example.test/pay 線上繳費。")).toEqual([]);
  });

  it("agrees with looksSuspicious", () => {
    expect(looksSuspicious(APPLE_LIKE)).not.toBeNull();
    expect(scamReasons(APPLE_LIKE).length).toBeGreaterThan(0);
  });
});
