import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

const TEXT = "示範國小通知：午餐費600元，請於2027年1月15日前繳交。";
const ok = {
  result: {
    schemaVersion: "1",
    warnings: [],
    items: [{ type: "payment", title: "午餐費", dueDate: "2027-01-15", amountMinor: 60000, currency: "TWD", evidence: "午餐費600元，請於2027年1月15日前繳交", needsReview: false, missingFields: [] }],
  },
  issues: [],
  usage: { costNtd: 0.01 },
  requestId: "r1",
};
const mockFetch = (status: number, body: unknown) => {
  const f = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
};
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

async function openForm() {
  const u = userEvent.setup();
  render(<App />);
  await u.click(screen.getByRole("radio", { name: "整理我的通知" }));
  return u;
}

describe("整理我的通知（計畫 A）", () => {
  it("needs an invite code, consent and content before it can send", async () => {
    const f = mockFetch(200, ok);
    const u = await openForm();
    const send = screen.getByRole("button", { name: "整理這則通知" });
    expect(send).toBeDisabled();
    await u.type(screen.getByLabelText("邀請碼"), "family-a");
    await u.type(screen.getByLabelText("通知內容"), TEXT);
    expect(send).toBeDisabled();
    expect(screen.getByText(/內容會傳送給 Anthropic/)).toBeInTheDocument();
    await u.click(screen.getByRole("checkbox", { name: /我已了解並同意/ }));
    expect(send).toBeEnabled();
    expect(f).not.toHaveBeenCalled();
  });

  it("shows the result on my own notice and lets me create the task", async () => {
    mockFetch(200, ok);
    const u = await openForm();
    await u.type(screen.getByLabelText("邀請碼"), "family-a");
    await u.type(screen.getByLabelText("通知內容"), TEXT);
    await u.click(screen.getByRole("checkbox", { name: /我已了解並同意/ }));
    await u.click(screen.getByRole("button", { name: "整理這則通知" }));
    expect(await screen.findByRole("heading", { name: /找到 1 件事/ })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "通知原文" })).getByText(/午餐費600元/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "建立 1 件事" }));
    expect(within(screen.getByRole("region", { name: "待辦清單" })).getByText(/午餐費/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "再整理一則" }));
    expect(screen.getByLabelText("通知內容")).toHaveValue("");
    expect(screen.getByLabelText("邀請碼")).toHaveValue("family-a"); // 同一分頁內記住邀請碼
  });

  it("shows the server's message when something goes wrong", async () => {
    sessionStorage.setItem("famigo-invite", "expired");
    mockFetch(403, { code: "FORBIDDEN", message: "邀請碼不正確或已停用。", requestId: "r2" });
    const u = await openForm();
    expect(screen.getByLabelText("邀請碼")).toHaveValue("expired");
    await u.type(screen.getByLabelText("通知內容"), TEXT);
    await u.click(screen.getByRole("checkbox", { name: /我已了解並同意/ }));
    await u.click(screen.getByRole("button", { name: "整理這則通知" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("邀請碼不正確或已停用。");
    expect(screen.getByLabelText("通知內容")).toHaveValue(TEXT);
    expect(screen.getByLabelText("邀請碼")).toHaveValue("");
    expect(sessionStorage.getItem("famigo-invite")).toBeNull();
  });

  it("switching back to an example keeps working", async () => {
    const u = await openForm();
    await u.click(screen.getByRole("radio", { name: "校外教學三件事" }));
    expect(screen.getByRole("heading", { name: /找到 3 件事/ })).toBeInTheDocument();
  });
});
