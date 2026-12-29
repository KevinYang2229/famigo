export const names = { owl: "閱讀博士", fox: "小狐狸" };
export type Skin = keyof typeof names;
export const accessories = {
  glasses: { name: "金框眼鏡", slot: "eyes" },
  beret: { name: "貝雷帽", slot: "head" },
  "santa-hat": { name: "聖誕帽", slot: "head" },
  scarf: { name: "圍巾", slot: "neck" },
} as const;
export type Accessory = keyof typeof accessories;
export const accessoryIds = Object.keys(accessories) as Accessory[];
function wear(items: Accessory[], id: Accessory): Accessory[] {
  return [...items.filter((item) => accessories[item].slot !== accessories[id].slot), id];
}
export function toggleAccessory(items: Accessory[], id: Accessory) {
  return items.includes(id) ? items.filter((item) => item !== id) : wear(items, id);
}
function restoreItems(raw: unknown): Accessory[] {
  if (!Array.isArray(raw)) return [];
  const selected = raw.filter((id): id is Accessory => accessoryIds.includes(id)).reduce<Accessory[]>(wear, []);
  return accessoryIds.filter((id) => selected.includes(id));
}
export type Profile = { skin: Skin; owl: string; fox: string; accessories: Accessory[] };
export const initial: Profile = { skin: "owl", owl: "", fox: "", accessories: [] };
export const displayName = (profile: Profile) => profile[profile.skin] || names[profile.skin];
export const welcome = (p: Profile) =>
  p.skin === "owl"
    ? "你好，我是" + displayName(p) + "。今天想先整理哪件事？"
    : "嗨！我是" + displayName(p) + "，一起來看看今天的家庭待辦吧！";
export function parseProfile(raw: string | null): Profile {
  try {
    const value = JSON.parse(raw ?? "null");
    if (value?.skin !== "owl" && value?.skin !== "fox") return initial;
    const clean = (v: unknown) => (typeof v === "string" && v.length <= 24 && !/[\x00-\x1f\x7f]/.test(v) ? v.trim() : "");
    return { skin: value.skin, owl: clean(value.owl), fox: clean(value.fox), accessories: restoreItems(value.accessories) };
  } catch {
    return initial;
  }
}
