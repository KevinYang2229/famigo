import { DailyBrief } from "./DailyBrief";
import { ownerIcons } from "./memberIcons";
import { MemberAvatar, readIcon } from "./MemberAvatar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { AuthClient } from "@supabase/auth-js";
import { MonthGrid } from "./MonthGrid";
import { familyChoices, familyFeed, waitingForMe } from "./familyFeed";
import { sharedRequest } from "./sharedTasks";
import type { CloudTask } from "./taskSync";
import { cardSurface, colors as C } from "./theme";

type Snapshot = {
  icons: Map<string, string>;
  family: string;
  choices: ReturnType<typeof familyChoices>;
  rows: CloudTask[];
};
type Props = {
  auth: InstanceType<typeof AuthClient>;
  uid: string;
  base: string;
  today: string;
  active: boolean;
  disabled: boolean;
};
export function FamilyHome({ auth, uid, base, today, active, disabled }: Props) {
  const [selected, select] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [refresh, reload] = useState(0);
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<"today" | "calendar" | "inbox">("today");
  const [day, setDay] = useState(today);
  const [read, setRead] = useState(new Set<string>());
  const [saving, setSaving] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const replyRequest = useRef<AbortController | null>(null);
  const refreshData = () => reload((n) => n + 1);
  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshData();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === "active" && !replyRequest.current && !reading.current) refreshData();
    }, 60000);
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [active]);
  useEffect(() => {
    if (!active || disabled || replyRequest.current) return;
    const c = new AbortController();
    reading.current = c;
    let live = true;
    const timer = setTimeout(() => c.abort(), 15000);
    async function fetchRows() {
      try {
        const {
          data: { session },
        } = await auth.getSession();
        if (session?.user.id !== uid || c.signal.aborted) throw Error();
        const directory = await sharedRequest(base, uid, session.access_token, c.signal);
        if (Array.isArray(directory) || c.signal.aborted) throw Error();
        const choices = familyChoices(uid, directory);
        const family =
          choices.find((f) => f.id === selected)?.id ?? ((!directory.members.length && directory.joined[0]?.id) || uid);
        const rows = await sharedRequest(base, uid, session.access_token, c.signal, family);
        if (!Array.isArray(rows) || c.signal.aborted) throw Error();
        if (live) {
          if (family !== selected) select(family);
          const icons = ownerIcons(family === uid ? (directory.memberDetails ?? []) : [], (id) => readIcon(uid, id));
          setSnapshot({ family, choices, rows, icons });
          setMessage("");
        }
      } catch {
        if (live && reading.current === c) {
          setSnapshot(undefined);
          setMessage("無法載入家庭安排，請重新整理。");
        }
      } finally {
        if (reading.current === c) reading.current = null;
        clearTimeout(timer);
      }
    }
    void fetchRows();
    return () => {
      live = false;
      if (reading.current === c) reading.current = null;
      clearTimeout(timer);
      c.abort();
    };
  }, [active, disabled, auth, base, uid, selected, refresh]);
  useEffect(
    () => () => {
      replyRequest.current?.abort();
    },
    [],
  );
  const reply = useCallback(
    async (original: CloudTask, action: "accept" | "decline") => {
      if (!snapshot || disabled || replyRequest.current) return;
      const c = new AbortController();
      reading.current?.abort();
      reading.current = null;
      replyRequest.current = c;
      const timer = setTimeout(() => c.abort(), 15000);
      setSaving(true);
      try {
        const {
          data: { session },
        } = await auth.getSession();
        if (session?.user.id !== uid || c.signal.aborted) throw Error();
        const result = await sharedRequest(base, uid, session.access_token, c.signal, snapshot.family, {
          original,
          action,
        });
        if (!Array.isArray(result) || c.signal.aborted) throw Error();
        setSnapshot((prev) =>
          prev?.family === snapshot.family
            ? { ...prev, rows: prev.rows.map((r) => (r.id === original.id ? result[0] : r)) }
            : prev,
        );
        setMessage(action === "accept" ? "已接受指派。" : "已拒絕指派。");
      } catch {
        setSnapshot(undefined);
        setMessage("無法確認回覆結果，請重新整理。");
      } finally {
        clearTimeout(timer);
        replyRequest.current = null;
        setSaving(false);
      }
    },
    [snapshot, disabled, auth, uid, base],
  );
  const feed = snapshot && familyFeed(snapshot.family, snapshot.rows, today, read);
  const date = mode === "calendar" ? day : today;
  const items = feed?.dates.get(date) ?? [];
  function button(label: string, press: () => void, picked = false) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: picked }}
        disabled={saving || disabled}
        style={[s.button, picked && s.active]}
        onPress={press}
      >
        <Text style={s.link}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Ionicons name="home-outline" color={C.brand} size={21} />
        <Text style={[s.title, { flex: 1 }]}>家庭安排</Text>
        {button("重新整理", refreshData)}
      </View>
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={s.note}>
          {message}
        </Text>
      )}
      {!snapshot && !message && <Text style={s.note}>正在載入家庭安排…</Text>}
      {snapshot && feed && (
        <>
          {snapshot.choices.length > 1 && (
            <View style={s.row}>
              {snapshot.choices.map((f) => (
                <View key={f.id} style={{ maxWidth: "100%" }}>
                  {button(
                    f.label,
                    () => {
                      if (f.id !== snapshot.family) {
                        setSnapshot(undefined);
                        setMessage("");
                        select(f.id);
                        refreshData();
                      }
                      setDay(today);
                    },
                    f.id === snapshot.family,
                  )}
                </View>
              ))}
            </View>
          )}
          <View style={s.row}>
            {button("今天", () => setMode("today"), mode === "today")}
            {button(
              "共同行事曆",
              () => {
                setDay(today);
                setMode("calendar");
              },
              mode === "calendar",
            )}
            {button("通知中心" + (feed.unread ? " · " + feed.unread : ""), () => setMode("inbox"), mode === "inbox")}
          </View>
          {mode === "today" && (
            <View style={{ backgroundColor: C.bg, padding: 14, borderRadius: 16, gap: 6 }}>
              <Text style={s.title}>每日家庭摘要</Text>
              <Text style={s.note}>
                今天還有 {feed.summary.today} 件 · 明天 {feed.summary.tomorrow} 件
              </Text>
              <Text style={[s.note, !!feed.summary.late && { color: C.warn }]}>
                逾期 {feed.summary.late} 件 · 待我回覆 {feed.summary.pending} 件
              </Text>
              {active && (
                <DailyBrief
                  key={snapshot.family + today}
                  base={base}
                  auth={auth}
                  today={today}
                  disabled={disabled || saving}
                  space={{
                    uid,
                    family: snapshot.family,
                    label: snapshot.choices.find((f) => f.id === snapshot.family)!.label,
                  }}
                />
              )}
              {!!feed.unread && button("查看 " + feed.unread + " 則未讀通知", () => setMode("inbox"), true)}
            </View>
          )}
          {mode === "calendar" && <MonthGrid day={day} today={today} dates={feed.dates} select={setDay} />}
          {mode === "inbox" ? (
            <>
              <Text style={s.note}>待我回覆、逾期及今明兩天到期的共享待辦。已讀標記暫存於本頁。</Text>
              {!!feed.unread &&
                button("全部標為已讀", () => setRead((prev) => new Set([...prev, ...feed.notices.map((n) => n.key)])))}
              {!feed.notices.length && <Text style={s.note}>目前沒有家庭通知。</Text>}
              {feed.notices.map((n) => (
                <View key={n.key}>
                  <View style={s.row}>
                    <Text style={[s.note, { flex: 1 }]}>{n.reason}</Text>
                    {n.unread ? (
                      button("標為已讀", () => setRead((prev) => new Set(prev).add(n.key)))
                    ) : (
                      <Text style={s.note}>已讀</Text>
                    )}
                  </View>
                  <FamilyEvent
                    icon={snapshot.icons.get(n.row.owner)}
                    row={n.row}
                    reply={reply}
                    disabled={saving || disabled}
                  />
                </View>
              ))}
            </>
          ) : (
            <>
              {!items.length && (
                <Text style={s.note}>{mode === "today" ? "今天沒有家庭共享行程。" : "這天沒有家庭共享行程。"}</Text>
              )}
              {items.map((row) => (
                <FamilyEvent
                  icon={snapshot.icons.get(row.owner)}
                  key={row.id}
                  row={row}
                  reply={reply}
                  disabled={saving || disabled}
                />
              ))}
            </>
          )}
          <Text style={s.note}>所選家庭最新 100 筆共享待辦 · 首頁開啟時每分鐘更新。</Text>
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: { ...cardSurface, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  title: { color: C.ink, fontWeight: "700", fontSize: 17 },
  note: { color: C.soft, lineHeight: 21, fontSize: 14 },
  button: { paddingHorizontal: 9, minHeight: 44, justifyContent: "center", borderRadius: 15 },
  active: { backgroundColor: C.peach },
  link: { fontSize: 15, color: C.brand, fontWeight: "600" },
  item: { borderTopWidth: 1, borderColor: C.line, paddingVertical: 10, gap: 6 },
});
function FamilyEvent({
  icon,
  row,
  reply,
  disabled,
}: {
  icon?: string;
  row: CloudTask;
  reply: (row: CloudTask, action: "accept" | "decline") => void;
  disabled: boolean;
}) {
  return (
    <View style={s.item}>
      <View style={s.row}>
        {!!row.owner && <MemberAvatar name={row.owner} icon={icon} />}
        <Text style={[s.title, { flex: 1 }]}>{row.title}</Text>
      </View>
      <Text style={s.note}>
        {row.date || "日期待定"} · {row.owner || "尚未指派"}
        {row.done
          ? " · 已完成"
          : row.assignment?.state === "declined"
            ? " · 已拒絕"
            : row.assignment?.state === "accepted"
              ? " · 已接受"
              : ""}
      </Text>
      {waitingForMe(row) && (
        <View style={s.row}>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            style={[s.button, s.active]}
            onPress={() => reply(row, "accept")}
          >
            <Text style={s.link}>接受指派</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            style={s.button}
            onPress={() => reply(row, "decline")}
          >
            <Text style={s.link}>拒絕</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
