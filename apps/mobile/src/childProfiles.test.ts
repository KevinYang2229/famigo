import { expect, it } from "vitest";
import { childFor, linkChildren, tasksForChild, parseChildren } from "./childProfiles";
import { eventBatch } from "./repeat";
import { addFromDrafts } from "./taskStore";
import { uploadFields } from "./taskSync";
const patch = { title: "散步", date: "2027-05-01", time: "", location: "" };
const tasks = addFromDrafts([], eventBatch([], patch, "每天", 2));
const profiles = [
  { id: "a", name: "測試甲", icon: "🐻", taskIds: [tasks[0].id] },
  { id: "b", name: "測試乙", icon: "🐱", taskIds: [] },
];
it("不同孩子可有同名同日行程，同一孩子不重複建立", () => {
  expect(eventBatch(tasksForChild(tasks, profiles, "a"), patch, "每天", 2)).toHaveLength(1);
  expect(eventBatch(tasksForChild(tasks, profiles, "b"), patch, "每天", 2)).toHaveLength(2);
});
it("移動標記、取消標記不改變原資料或上傳內容", () => {
  const id = tasks[0].id;
  const moved = linkChildren(profiles, tasks, new Map([[id, "b"]]));
  expect(childFor(moved, id)?.name).toBe("測試乙");
  expect(childFor(profiles, id)?.name).toBe("測試甲");
  expect(childFor(linkChildren(moved, tasks, new Map([[id, ""]])), id)).toBeUndefined();
  expect(uploadFields("test", { key: "test", local: tasks[0] })).toEqual({
    uid: "test",
    title: patch.title,
    date: patch.date,
    done: false,
  });
});
it("拒絕一個待辦被多份檔案重複標記", () => {
  expect(() => parseChildren([profiles[0], { ...profiles[1], taskIds: profiles[0].taskIds }])).toThrow();
});
