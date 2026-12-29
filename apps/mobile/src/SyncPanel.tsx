import { colors as C } from "./theme";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, Text, View, StyleSheet } from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import type { Task } from "@famigo/core/src/review";
import { compareTasks, applyCloud, syncRequest, type CloudTask, type Difference } from "./taskSync";

type Props = {
  uid: string;
  account: string;
  auth: InstanceType<typeof AuthClient>;
  base: string;
  tasks: Task[];
  onChange: (tasks: Task[]) => boolean;
  disabled: boolean;
};
export function SyncPanel({ uid, account, auth, base, tasks, onChange, disabled }: Props) {
  const [rows, setRows] = useState<CloudTask[]>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, []);
  async function run(change?: Difference) {
    if (active.current || disabled || !mounted.current) return;
    const controller = new AbortController();
    active.current = controller;
    const timer = setTimeout(() => controller.abort(), 18000);
    setBusy(true);
    setMessage("");
    try {
      const { data } = await auth.getSession();
      if (data.session?.user.id !== uid) throw Error("請重新登入。");
      const result = await syncRequest(base, uid, data.session.access_token, controller.signal, change);
      if (controller.signal.aborted) return;
      if (change) {
        setRows((prev) => [result[0], ...(prev || []).filter((t) => t.id !== result[0].id)].slice(0, 100));
        setMessage("已更新雲端待辦。");
      } else setRows(result);
    } catch (error) {
      setRows(undefined);
      setMessage(
        error instanceof Error && /^[\u4e00-\u9fff]/.test(error.message) ? error.message : "無法確認同步結果，請重新比對。",
      );
    } finally {
      if (controller.signal.aborted) setMessage("連線逾時，請重新比對。");
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
    }
  }
  function confirm(d: Difference) {
    if (!d.local) return;
    Alert.alert(
      "確認上傳至 " + account,
      [
        d.local.title,
        d.local.date || "未定日期",
        d.local.done ? "已完成" : "待處理",
        "此空間的家庭成員和 AI 助理可查看。",
      ].join("\n"),
      [
        { text: "取消", style: "cancel" },
        { text: "確認上傳", onPress: () => void run(d) },
      ],
    );
  }
  const diffs = rows ? compareTasks(tasks, rows) : [];
  const locked = disabled || busy;
  return (
    <View style={s.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={s.line}
        onPress={() => {
          setOpen(!open);
          if (!open) void run();
        }}
      >
        <Text style={s.title}>待辦同步</Text>
        <Text style={s.action}>{open ? "收合" : "比對雲端"}</Text>
      </Pressable>
      {open && (
        <>
          <Text style={s.note}>{account} · 本人建立的家庭空間</Text>
          <Text style={s.note}>
            只比對雲端最新 100 筆中未指派的待辦。標題與日期相同視為同一筆。修改標題或日期會形成新項目，刪除不會連動。
          </Text>
          <Text style={s.note}>逐筆上傳標題、日期與完成狀態。下載後保存在手機，登出仍可見。</Text>
          <Pressable disabled={locked} accessibilityRole="button" onPress={() => void run()}>
            <Text style={s.action}>{busy ? "處理中…" : "重新比對"}</Text>
          </Pressable>
          {!!message && (
            <Text accessibilityLiveRegion="polite" style={s.note}>
              {message}
            </Text>
          )}
          {rows && !busy && !diffs.length && <Text style={s.note}>比對範圍內沒有差異。</Text>}
          {diffs.map((d) => (
            <View key={d.key} style={s.item}>
              <Text style={s.title}>{d.local?.title || d.remote?.title}</Text>
              <Text style={s.note}>{d.local?.date || d.remote?.date || "未定日期"}</Text>
              <Text style={s.note}>
                手機 · {status(d.local)}　雲端 · {status(d.remote)}
              </Text>
              {d.duplicate ? (
                <Text style={s.note}>有同名同日期的待辦，請先區分標題。</Text>
              ) : (
                <View style={s.line}>
                  {d.local && (
                    <Pressable disabled={locked} accessibilityRole="button" onPress={() => confirm(d)}>
                      <Text style={s.action}>{d.remote ? "採用手機狀態" : "上傳至雲端"}</Text>
                    </Pressable>
                  )}
                  {d.remote && (
                    <Pressable
                      disabled={locked}
                      accessibilityRole="button"
                      onPress={() => {
                        if (!onChange(applyCloud(tasks, d.remote!))) return;
                        setMessage("已更新手機待辦。");
                      }}
                    >
                      <Text style={s.action}>{d.local ? "採用雲端狀態" : "加入手機清單"}</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}
function status(t?: Task | CloudTask) {
  return !t ? "未比對到" : t.done ? "已完成" : "待處理";
}
const s = StyleSheet.create({
  section: { borderTopWidth: 1, borderColor: C.line, gap: 8 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", minHeight: 44 },
  action: { color: C.brand, fontWeight: "600", paddingVertical: 12 },
  title: { fontSize: 16, fontWeight: "700", color: C.ink },
  note: { fontSize: 14, lineHeight: 21, color: C.soft },
  item: { padding: 12, borderRadius: 12, backgroundColor: C.bg, gap: 4 },
});
