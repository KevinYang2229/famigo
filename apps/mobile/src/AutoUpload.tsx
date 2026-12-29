import { colors as C } from "./theme";
import type { Task } from "@famigo/core/src/review";
import type { AuthClient } from "@supabase/auth-js";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, Switch, Text, View, StyleSheet } from "react-native";
import { off, pending, settle } from "./autoSync";
import { loadAuto, writeWorkspace, loadTasks } from "./storage";
import { SyncConflict, syncRequest } from "./taskSync";
import type { Scope } from "./workspace";

export function AutoUpload({
  scope,
  uid,
  account,
  base,
  auth,
  tasks,
  disabled,
}: {
  scope: Scope;
  uid: string;
  account: string;
  base: string;
  auth: InstanceType<typeof AuthClient>;
  tasks: Task[];
  disabled: boolean;
}) {
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [revision, refresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [auto, setAuto] = useState(() => loadAuto(scope));
  useEffect(() => {
    if (disabled) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const stop = setTimeout(() => controller.abort(), 20000);
    async function step() {
      const config = loadAuto(scope);
      const change = pending(config, tasks)[0];
      if (!change) {
        setAuto(config);
        setFailed(false);
        return;
      }
      const { data } = await auth.getSession();
      if (!active) return;
      if (controller.signal.aborted) throw Error();
      if (!data.session || data.session.user.id !== uid) throw Error();
      let row;
      try {
        [row] = await syncRequest(base, uid, data.session.access_token, controller.signal, change);
      } catch (e) {
        if (!(e instanceof SyncConflict)) throw e;
      }
      if (controller.signal.aborted) throw Error();
      const current = loadTasks(scope);
      if (
        !current ||
        JSON.stringify(current) !== JSON.stringify(tasks) ||
        JSON.stringify(loadAuto(scope)) !== JSON.stringify(config)
      )
        return;
      const next = settle(config, change, row);
      writeWorkspace(scope, current, next);
      setAuto(next);
      setFailed(false);
      refresh((n) => n + 1);
    }
    let active = true;
    void Promise.resolve()
      .then(() => (active ? step() : undefined))
      .catch(() => {
        if (!active) return;
        setFailed(true);
        retry = setTimeout(() => refresh((n) => n + 1), 60000);
      })
      .finally(() => clearTimeout(stop));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(stop);
      clearTimeout(retry);
    };
  }, [scope, uid, base, auth, tasks, disabled, revision]);
  const count = pending(auto, tasks).length;
  const conflicts = auto.links.filter((l) => l.conflict).length;
  function toggle(enabled: boolean) {
    Alert.alert(
      enabled ? "啟用自動上傳？" : "關閉自動上傳？",
      enabled
        ? `帳號：${account}\n只上傳啟用後新增的標題、日期和完成狀態。家庭成員和 AI 可讀取。既有待辦、改名、改日期與刪除不會自動同步。`
        : "停止追蹤並清除待上傳佇列，手機與雲端的待辦都會保留。",
      [
        { text: "取消", style: "cancel" },
        {
          text: enabled ? "啟用" : "關閉",
          onPress: () => {
            if (!alive.current) return;
            try {
              const current = loadTasks(scope);
              if (!current) throw Error();
              const next = enabled ? { enabled: true, links: [] } : off;
              writeWorkspace(scope, current, next);
              setAuto(next);
              setFailed(false);
              refresh((n) => n + 1);
            } catch {
              Alert.alert("設定未儲存，請重試。");
            }
          },
        },
      ],
    );
  }
  return (
    <View>
      <View style={s.row}>
        <Text style={s.label}>自動上傳新增待辦</Text>
        <Switch accessibilityLabel="自動上傳新增待辦" disabled={disabled} value={auto.enabled} onValueChange={toggle} />
      </View>
      {auto.enabled && (
        <Text style={s.note}>僅追蹤啟用後新增的待辦與完成狀態。改名或改日期後請手動比對。待上傳 {count} 筆。</Text>
      )}
      {conflicts > 0 && <Text style={s.note}>有 {conflicts} 筆已停止自動追蹤，請在「待辦同步」手動核對。</Text>}
      {failed && (
        <Pressable accessibilityRole="button" onPress={() => refresh((n) => n + 1)}>
          <Text style={s.note}>上傳未完成，已保留在手機。點此重試。</Text>
        </Pressable>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  label: { fontWeight: "600", color: C.ink },
  note: { fontSize: 14, lineHeight: 22, color: C.soft },
});
