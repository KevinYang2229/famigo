import { File, Paths } from "expo-file-system";
import type { Task } from "@famigo/core/src/review";
import { off, track, type AutoSync, type Change } from "./autoSync";
import { parseTasks } from "./taskStore";
import { workspaceKeys, type Scope } from "./workspace";

const path = (name: string) => new File(Paths.document, name);
const legacy = () => path("famigo-tasks.json");
function read(file: File): Task[] {
  if (!file.exists) return [];
  const text = file.textSync();
  const raw = JSON.parse(text);
  const tasks = parseTasks(text);
  if (raw?.v !== 1 || !Array.isArray(raw.tasks) || tasks.length !== raw.tasks.length) throw Error("待辦檔案格式異常");
  return tasks;
}

export function loadTasks(scope: Scope) {
  try {
    return read(path(workspaceKeys(scope).file));
  } catch {
    return null;
  }
}

export function loadAuto(scope: Scope): AutoSync {
  if (scope === "guest") return off;
  const file = path(workspaceKeys(scope).file);
  if (!file.exists) return off;
  const config = JSON.parse(file.textSync()).auto;
  return config?.enabled === true && Array.isArray(config.links) ? config : off;
}

export function saveTasks(scope: Scope, tasks: Task[], change: Change = "local") {
  const before = read(path(workspaceKeys(scope).file));
  const auto = track(loadAuto(scope), before, tasks, change);
  writeWorkspace(scope, tasks, auto);
}

export function writeWorkspace(scope: Scope, tasks: Task[], auto: AutoSync) {
  const name = workspaceKeys(scope).file;
  const temp = path(name + ".tmp");
  temp.create({ overwrite: true });
  temp.writeSync(JSON.stringify({ v: 1, tasks, auto: scope === "guest" ? off : auto }));
  temp.moveSync(path(name), { overwrite: true });
}

// Old files have no UID. Never expose them in guest mode or assign them on sign-in.
export function legacyCount() {
  try {
    return read(legacy()).length;
  } catch {
    return -1;
  }
}
export function importLegacy(scope: Scope) {
  if (scope === "guest") throw Error("需要會員身分");
  const old = legacy();
  const saved = path(workspaceKeys(scope).file + ".legacy");
  if (!old.exists || saved.exists) throw Error("舊清單已移轉");
  const incoming = read(old);
  const current = read(path(workspaceKeys(scope).file));
  const next = [...current, ...incoming.map((t) => ({ ...t, id: "legacy-" + t.id }))];
  if (new Set(next.map((t) => t.id)).size !== next.length) throw Error("待辦識別碼重複");
  old.moveSync(saved);
  try {
    saveTasks(scope, next, "import");
  } catch (error) {
    saved.moveSync(legacy());
    throw error;
  }
  return next;
}
