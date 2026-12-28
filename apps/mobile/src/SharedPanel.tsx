import { InvitePanel } from "./InvitePanel";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import { sharedRequest, type Directory } from "./sharedTasks";
import type { CloudTask } from "./taskSync";

export function SharedPanel({
  uid,
  auth,
  base,
  disabled,
}: {
  uid: string;
  auth: InstanceType<typeof AuthClient>;
  base: string;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [directory, setDirectory] = useState<Directory>();
  const [family, setFamily] = useState("");
  const [rows, setRows] = useState<CloudTask[]>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function load(id?: string, task?: CloudTask) {
    if (disabled || active.current) return;
    const c = new AbortController();
    active.current = c;
    const timer = setTimeout(() => c.abort(), 15000);
    setBusy(true);
    setMessage("");
    if (!task) setRows(undefined);
    setFamily(id || "");
    if (!id) setDirectory(undefined);
    try {
      const { data } = await auth.getSession();
      if (data.session?.user.id !== uid || c.signal.aborted) throw Error("請重新登入。");
      const result = await sharedRequest(base, uid, data.session.access_token, c.signal, id, task);
      if (c.signal.aborted) return;
      if (Array.isArray(result)) {
        if (task) setRows((prev) => prev?.map((r) => (r.id === task.id ? result[0] : r)));
        else setRows(result);
      } else setDirectory(result);
    } catch (e) {
      setRows(undefined);
      setMessage(e instanceof Error && /^[一-鿿]/.test(e.message) ? e.message : "無法確認結果，請重新整理。");
    } finally {
      if (c.signal.aborted) {
        setRows(undefined);
        setMessage("連線逾時，請重新整理。");
      }
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
    }
  }
  const blocked = busy || disabled;
  return (
    <View style={s.panel}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        disabled={blocked}
        onPress={() => {
          setOpen(!open);
          if (!open) void load();
          else {
            setDirectory(undefined);
            setRows(undefined);
          }
        }}
      >
        <Text style={s.title}>家庭共享待辦　{open ? "−" : "＋"}</Text>
      </Pressable>
      {open && (
        <>
          <InvitePanel uid={uid} base={base} auth={auth} disabled={blocked} onJoined={() => void load()} />
          <Text style={s.note}>勾選會直接更新家庭雲端清單。最新 100 筆，不會匯入手機。</Text>
          {directory && (
            <>
              <Text style={s.note}>我的家庭成員 · {directory.members.join("、") || "尚無其他成員"}</Text>
              <View style={s.wrap}>
                {[{ id: uid, nickname: "" }, ...directory.joined].map((f) => (
                  <Pressable
                    key={f.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: family === f.id }}
                    disabled={blocked}
                    onPress={() => void load(f.id)}
                    style={[s.chip, family === f.id && s.selected]}
                  >
                    <Text style={family === f.id ? s.white : s.action}>
                      {f.id === uid ? "我的家庭" : "家庭 " + f.id.slice(-6) + " · 我是 " + f.nickname}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {!family && (
                <Text style={s.note}>
                  {directory.joined.length ? "選擇家庭查看待辦。" : "尚未加入其他家庭，可查看自己的雲端待辦。"}
                </Text>
              )}
            </>
          )}
          {rows?.length === 0 && <Text style={s.note}>目前沒有共享待辦。</Text>}
          {rows?.map((t) => (
            <Pressable
              key={t.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: t.done, disabled: blocked }}
              disabled={blocked}
              onPress={() => void load(family, t)}
              style={s.item}
            >
              <Text style={s.action}>{t.done ? "☑" : "☐"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[s.title, t.done && s.done]}>{t.title}</Text>
                <Text style={s.note}>
                  {t.date || "無日期"} · {t.owner || "未指派"}
                </Text>
              </View>
            </Pressable>
          ))}
          {!!message && (
            <Text accessibilityRole="alert" style={s.note}>
              {message}
            </Text>
          )}
          {busy ? (
            <Text style={s.note}>處理中…</Text>
          ) : (
            <View style={s.wrap}>
              {!!family && (
                <Pressable disabled={blocked} accessibilityRole="button" onPress={() => void load(family)}>
                  <Text style={s.action}>重新整理待辦</Text>
                </Pressable>
              )}
              <Pressable disabled={blocked} accessibilityRole="button" onPress={() => void load()}>
                <Text style={s.action}>重新載入家庭</Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  panel: { gap: 10, paddingVertical: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  chip: { padding: 12, backgroundColor: "#E7F4F0", borderRadius: 16 },
  selected: { backgroundColor: "#126554" },
  white: { color: "#fff" },
  action: { fontSize: 16, color: "#126554", fontWeight: "600" },
  title: { fontSize: 16, fontWeight: "600", color: "#172B29" },
  note: { fontSize: 14, lineHeight: 21, color: "#4A5C59" },
  item: { flexDirection: "row", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderColor: "#DAE7E3" },
  done: { textDecorationLine: "line-through", color: "#59716C" },
});
