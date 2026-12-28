/** D-14：待辦存成 App 私有文件夾裡的一個 JSON 檔（刪 App 會移除本機資料，雲端副本保留）。 */
import { File, Paths } from "expo-file-system";
import type { Task } from "@famigo/core/src/review";
import { parseTasks, serializeTasks } from "./taskStore";

const file = () => new File(Paths.document, "famigo-tasks.json");

export function loadTasks(): Task[] {
  try {
    const f = file();
    return f.exists ? parseTasks(f.textSync()) : [];
  } catch {
    return [];
  }
}

export async function saveTasks(tasks: Task[]): Promise<void> {
  const f = file();
  if (!f.exists) f.create();
  await f.write(serializeTasks(tasks));
}
