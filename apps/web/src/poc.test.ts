import { describe, expect, it, vi } from "vitest";
import { POC_CONSENT_VERSION, POC_INVITE_HEADER } from "@famigo/contracts/poc-constants";
import { extractMyNotice, fitWithin, taipeiToday } from "./poc";

const okBody = {
  result: { schemaVersion: "1", items: [], warnings: [] },
  issues: [],
  usage: { costNtd: 0.01 },
  requestId: "r1",
};
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

describe("extractMyNotice", () => {
  it("sends the invite in a header and the consent version in the body", async () => {
    const f = reply(200, okBody);
    const r = await extractMyNotice({ invite: " family-a ", input: { kind: "text", text: "通知" }, referenceDate: "2026-12-21" }, f);
    expect(r).toEqual({ ok: true, data: okBody });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/poc/extract");
    expect((init.headers as Record<string, string>)[POC_INVITE_HEADER]).toBe("family-a");
    expect(JSON.parse(init.body as string)).toEqual({ kind: "text", text: "通知", referenceDate: "2026-12-21", consentVersion: POC_CONSENT_VERSION });
  });

  it("shows the server's message for known errors", async () => {
    const r = await extractMyNotice(
      { invite: "x", input: { kind: "text", text: "通知" }, referenceDate: "2026-12-21" },
      reply(403, { code: "FORBIDDEN", message: "邀請碼不正確或已停用。", requestId: "r2" }),
    );
    expect(r).toEqual({ ok: false, invalidInvite: true, message: "邀請碼不正確或已停用。" });
  });

  it("explains network failures and unexpected replies plainly", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const r1 = await extractMyNotice({ invite: "x", input: { kind: "text", text: "a" }, referenceDate: "2026-12-21" }, offline);
    expect(r1).toEqual({ ok: false, message: "連不上伺服器，請確認網路後再試一次。" });
    const r2 = await extractMyNotice({ invite: "x", input: { kind: "text", text: "a" }, referenceDate: "2026-12-21" }, reply(502, "<html>"));
    expect(r2).toEqual({ ok: false, message: "目前無法整理這則通知，請稍後再試一次。" });
  });
});

describe("fitWithin", () => {
  it("shrinks the long side to the limit and keeps the ratio", () => {
    expect(fitWithin(4032, 3024, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3024, 4032, 2000)).toEqual({ width: 1500, height: 2000 });
  });
  it("never enlarges small photos", () => {
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });
});

describe("taipeiToday", () => {
  it("uses Taiwan time, not the device time zone", () => {
    expect(taipeiToday(new Date("2026-12-21T16:30:00Z"))).toBe("2026-12-22");
    expect(taipeiToday(new Date("2026-12-21T15:59:00Z"))).toBe("2026-12-21");
  });
});
