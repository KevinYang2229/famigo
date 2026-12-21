import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

describe("demo flow", () => {
  it("creates only the checked items, once, and lists them", async () => {
    const u = userEvent.setup();
    render(<App />);
    expect(screen.getByRole("heading", { name: /找到 3 件事/ })).toBeInTheDocument();
    await u.click(screen.getByRole("checkbox", { name: "建立「戶外寫生攜帶物品」" }));
    const create = screen.getByRole("button", { name: "建立 2 件事" });
    await u.click(create);
    expect(screen.getByRole("status")).toHaveTextContent("已建立 2 件事");
    const list = screen.getByRole("region", { name: "待辦清單" });
    expect(within(list).getByText("校外教學費")).toBeInTheDocument();
    expect(within(list).queryByText("戶外寫生攜帶物品")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /建立 \d+ 件事/ })).not.toBeInTheDocument();
  });

  it("applies edits to the amount before creating", async () => {
    const u = userEvent.setup();
    render(<App />);
    const amount = screen.getAllByLabelText("金額（新台幣）")[0]!;
    await u.clear(amount);
    await u.type(amount, "3000");
    await u.click(screen.getByRole("button", { name: /建立 3 件事/ }));
    expect(within(screen.getByRole("region", { name: "待辦清單" })).getByText("NT$3,000")).toBeInTheDocument();
  });

  it("undo removes what was just created", async () => {
    const u = userEvent.setup();
    render(<App />);
    await u.click(screen.getByRole("button", { name: /建立 3 件事/ }));
    await u.click(screen.getByRole("button", { name: "復原" }));
    expect(screen.queryByRole("region", { name: "待辦清單" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /建立 3 件事/ })).toBeInTheDocument();
  });

  it("explains an ignored instruction inside the notice", async () => {
    const u = userEvent.setup();
    render(<App />);
    await u.click(screen.getByRole("radio", { name: "夾帶奇怪指示的通知" }));
    expect(screen.getByText(/Famigo 不會照做/)).toBeInTheDocument();
  });

  it("marks a task done", async () => {
    const u = userEvent.setup();
    render(<App />);
    await u.click(screen.getByRole("button", { name: /建立 3 件事/ }));
    const done = screen.getByRole("checkbox", { name: "完成「校外教學費」" });
    await u.click(done);
    expect(done).toBeChecked();
  });
});
