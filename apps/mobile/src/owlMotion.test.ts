import { it, expect } from "vitest";
import { movement, resting, wingAngles } from "./owlMotion";
it("夜間與白天使用不同待機動作", () => {
  expect([21, 22, 0, 5, 6].map(resting)).toEqual(["idle", "night", "night", "night", "idle"]);
});
it("揮手、慶祝和回覆在預定時間內回正", () => {
  for (const mode of ["wave", "cheer", "reply"] as const) {
    const steps = movement(mode);
    expect(steps.at(-1)?.slice(1)).toEqual([0, 0]);
    expect(steps.reduce((sum, [ms]) => sum + ms, 0)).toBeLessThanOrEqual({ wave: 900, cheer: 1100, reply: 1150 }[mode]);
  }
});
it("翅膀從肩膀起落，揮手比待機的幅度大", () => {
  for (const mode of ["idle", "night", "wave", "cheer", "reply", "think"] as const) {
    expect(wingAngles(mode)[0]).toBe(0);
    expect(wingAngles(mode).at(-1)).toBe(0);
  }
  expect(Math.min(...wingAngles("wave"))).toBeLessThan(Math.min(...wingAngles("idle")));
});
