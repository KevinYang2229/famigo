import { expect, it } from "vitest";
import { ownerIcons } from "./memberIcons";
it("同名家人依指派標記顯示頭像，標記衝突則不套用", () => {
  const entries = [
    { id: "a123456", nickname: "甲" },
    { id: "b654321", nickname: "甲" },
  ];
  const icons = ownerIcons(entries, (id) => (id === "a123456" ? "🐨" : "🐱"));
  expect(icons.get("甲 · 123456")).toBe("🐨");
  expect(icons.get("甲 · 654321")).toBe("🐱");
  expect(ownerIcons([...entries, { id: "c123456", nickname: "甲" }], () => "🐰").get("甲 · 123456")).toBe("");
});
