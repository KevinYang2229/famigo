import { it, expect } from "vitest";
import { shoppingTitle, shoppingRows } from "./shopping";

it("購物標記只加一次", () => {
  expect(shoppingTitle(" 牛奶 2 瓶 ")).toBe("【採買】牛奶 2 瓶");
  expect(shoppingTitle("【採買】茶")).toBe("【採買】茶");
});
it("排除一般待辦和空品項，待買優先且不改變原始順序", () => {
  const rows = ["【採買】麵包", "繳費", "【採買】", "【採買】牛奶"].map((title, i) => ({
    id: String(i),
    title,
    done: i === 0,
    date: "",
    owner: "",
  }));
  expect(shoppingRows(rows).map((r) => r.id)).toEqual(["3", "0"]);
  expect(rows[0].id).toBe("0");
});
