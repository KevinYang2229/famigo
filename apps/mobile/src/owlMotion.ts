export type Motion = "idle" | "night" | "think" | "wave" | "cheer" | "reply";
export const resting = (hour: number): Motion => (hour >= 22 || hour < 6 ? "night" : "idle");
// Duration (ms), vertical offset (dp), tilt (degrees). Finish gestures at neutral.
export function movement(mode: Motion): [number, number, number][] {
  switch (mode) {
    case "idle":
      return [
        [1850, -1.6, 0],
        [1850, 0, 0],
      ];
    case "night":
      return [
        [2450, -1, 0],
        [2450, 0, 0],
      ];
    case "think":
      return [
        [700, -1, 4],
        [1150, -2, 1],
        [1050, 0, 2],
      ];
    case "wave":
      return [
        [210, -1, -4],
        [310, -2, 5],
        [210, -1, -2],
        [170, 0, 0],
      ];
    case "reply":
      return [
        [220, 2.6, 1],
        [270, -1, 0],
        [230, 1.6, -1],
        [310, 0, 0],
      ];
    case "cheer":
      return [
        [120, 1, 0],
        [220, -4, -3],
        [240, 1, 1],
        [180, -2, 2],
        [240, 0, 0],
      ];
  }
}

export function wingAngles(mode: Motion): number[] {
  if (mode === "wave") return [0, -100, -75, -102, -75, -100, -40, 0];
  if (mode === "cheer") return [0, -85, -45, -95, -40, -80, 0];
  if (mode === "think") return [0, -93, -98, -93, 0];
  return [0, -4, 0];
}
