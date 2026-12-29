import { it, expect } from "vitest";
import { toggleAccessory, displayName, initial, parseProfile, welcome } from "./mascotProfile";
import { workspaceKeys } from "./workspace";
it("舊值與損毀設定安全回到閱讀博士", () => {
  for (const raw of [null, "bad", "{}", '{"skin":"unknown"}']) expect(parseProfile(raw)).toEqual(initial);
  expect(displayName(initial)).toBe("閱讀博士");
});
it("角色各自保留名稱，還原預設名不更動另一角色", () => {
  const profile = parseProfile(JSON.stringify({ skin: "fox", owl: "阿書", fox: " 小橘 " }));
  expect(displayName(profile)).toBe("小橘");
  expect(welcome(profile)).toContain("小橘");
  expect(displayName({ ...profile, skin: "owl" })).toBe("阿書");
  expect(displayName({ ...profile, fox: "" })).toBe("小狐狸");
});
it("會員及訪客的角色儲存鍵分開", () => {
  expect(
    new Set([workspaceKeys("guest").mascot, workspaceKeys("member-a").mascot, workspaceKeys("member-b").mascot]).size,
  ).toBe(3);
});
it("舊設定保留名稱，無效配件會略過，同位置採最後一件", () => {
  expect(parseProfile('{"skin":"owl","owl":"小書"}')).toEqual({ ...initial, owl: "小書" });
  expect(
    parseProfile(
      JSON.stringify({ ...initial, accessories: ["beret", "unknown", "glasses", "glasses", "santa-hat", "scarf"] }),
    ).accessories,
  ).toEqual(["glasses", "santa-hat", "scarf"]);
});
it("互換帽子不影響其他配件，切換角色仍保留穿搭", () => {
  const worn = toggleAccessory(["glasses", "beret", "scarf"], "santa-hat");
  expect(worn).toEqual(["glasses", "scarf", "santa-hat"]);
  const saved = parseProfile(JSON.stringify({ ...initial, skin: "fox", accessories: worn }));
  expect(toggleAccessory(saved.accessories, "santa-hat")).toEqual(["glasses", "scarf"]);
  expect(saved.accessories).toContain("santa-hat");
});
