import { displayName, welcome, type Profile } from "./mascotProfile";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import { taipeiToday } from "@famigo/contracts/src/poc-client";
import type { Draft } from "@famigo/core/src/review";
import { askAgent, localDraft, type Turn, type Candidate } from "./familyAgent";
const errors: Record<number, string> = {
  400: "請檢查提問內容。",
  401: "登入已過期，請重新驗證會員。",
  403: "無法使用這個空間，請重新驗證會員。",
  413: "問題過長，請縮短內容。",
  429: "今日次數或本月用量已達上限。",
  503: "助理尚未就緒，請稍後再試。",
};
export function FamilyChat({
  onMotion,
  profile,
  auth,
  uid,
  base,
  onAdd,
  disabled,
}: {
  onMotion?: (motion?: "think" | "reply") => void;
  profile: Profile;
  auth: InstanceType<typeof AuthClient>;
  uid: string;
  base: string;
  onAdd: (draft: Draft) => boolean;
  disabled: boolean;
}) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<Turn[]>([]);
  const [drafts, setDrafts] = useState<Candidate[]>([]);
  useEffect(() => () => onMotion?.(), [onMotion]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(true);
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  async function send() {
    if (disabled || active.current || !input.trim() || drafts.length) return;
    const control = new AbortController();
    active.current = control;
    let answered = false;
    onMotion?.("think");
    setBusy(true);
    setMessage("");
    const timer = setTimeout(() => control.abort(), 100000);
    try {
      const { data } = await auth.getSession();
      if (!data.session || data.session.user.id !== uid) {
        setMessage(errors[401]);
        return;
      }
      if (control.signal.aborted) return;
      const result = await askAgent(base, data.session, input, taipeiToday(), history, control.signal);
      if (control.signal.aborted) return;
      if (typeof result === "number") {
        setMessage(errors[result] || "無法取得回覆，請稍後再試。");
        return;
      }
      answered = true;
      setInput("");
      setHistory([...history, { question: input.trim(), answer: result.reply }].slice(-6));
      setDrafts(result.drafts);
      setMessage("今日剩餘 " + result.remaining + " 次");
    } catch {
      setMessage("連線失敗，問題已保留。");
    } finally {
      clearTimeout(timer);
      if (control.signal.aborted) setMessage("提問已中止，可能仍會扣除次數。");
      if (active.current === control) onMotion?.(answered && !control.signal.aborted ? "reply" : undefined);
      active.current = null;
      setBusy(false);
    }
  }
  return (
    <View style={s.box}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={s.bar}
      >
        <View style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Text style={[s.heading, { flex: 1 }]}>{displayName(profile)}</Text>
        </View>
        <Text style={s.link}>{open ? "收合" : "開始對話"}</Text>
      </Pressable>
      {open && (
        <>
          {!history.length && <Text style={s.answer}>{welcome(profile)}</Text>}
          <Text style={s.note}>
            只查詢本人空間最新 100 筆雲端待辦。未上傳的待辦可透過「我的 → 待辦同步」上傳。送出會提供問題與最近 6 輪對話給
            AI，並使用提問額度。切換分頁保留對話，進入待辦編輯、整理通知或登出後會清除。
          </Text>
          {history.map((turn, i) => (
            <View key={i} style={s.group}>
              <Text style={s.user}>{turn.question}</Text>
              <Text selectable style={s.answer}>
                {turn.answer}
              </Text>
            </View>
          ))}
          {!!message && (
            <Text accessibilityLiveRegion="polite" style={s.note}>
              {message}
            </Text>
          )}
          {!!drafts.length && (
            <Text style={s.note}>請核對後逐筆加入手機清單。負責人僅供參考。啟用自動上傳後，確認加入的待辦也會上傳。</Text>
          )}
          {drafts.map((d, i) => (
            <View key={i} style={s.draft}>
              <Text style={s.heading}>{d.title}</Text>
              <Text style={s.note}>
                {d.date || "未定日期"} · {d.owner || "未指定負責人"}
              </Text>
              <View style={s.bar}>
                <Pressable accessibilityRole="button" onPress={() => setDrafts(drafts.filter((x) => x !== d))}>
                  <Text style={s.link}>略過</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => {
                    if (!onAdd(localDraft(d))) return;
                    setDrafts(drafts.filter((x) => x !== d));
                    setMessage("已加入手機待辦。");
                  }}
                >
                  <Text style={s.link}>確認加入手機</Text>
                </Pressable>
              </View>
            </View>
          ))}
          {!drafts.length && (
            <>
              <TextInput
                accessibilityLabel="詢問家庭助理"
                placeholder="今天需要什麼協助？"
                multiline
                maxLength={4000}
                style={s.input}
                editable={!busy}
                value={input}
                onChangeText={setInput}
              />
              <View style={s.bar}>
                <Pressable
                  disabled={busy}
                  accessibilityRole="button"
                  onPress={() => {
                    setHistory([]);
                    setMessage("");
                    onMotion?.();
                    setInput("");
                  }}
                >
                  <Text style={s.link}>清除對話</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={!busy && (disabled || !input.trim())}
                  onPress={() => (busy ? active.current?.abort() : void send())}
                >
                  <Text style={[s.send, !busy && (!input.trim() || disabled) && s.dim]}>
                    {busy ? "停止提問" : "送出提問"}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  box: { borderTopWidth: 1, borderColor: "#D9DED8", gap: 10, paddingBottom: 6 },
  bar: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  heading: { fontSize: 16, fontWeight: "700", color: "#172B29" },
  link: { color: "#176B60", fontWeight: "600", paddingVertical: 12 },
  note: { fontSize: 14, lineHeight: 21, color: "#4A5C59" },
  group: { gap: 10 },
  user: {
    alignSelf: "flex-end",
    backgroundColor: "#E4F4EE",
    maxWidth: "92%",
    padding: 12,
    borderRadius: 14,
    color: "#172B29",
  },
  answer: { fontSize: 16, lineHeight: 25, color: "#172B29" },
  draft: { backgroundColor: "#F7F8F5", borderRadius: 12, padding: 12, gap: 6 },
  input: {
    minHeight: 64,
    maxHeight: 150,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D9DED8",
    color: "#172B29",
  },
  send: { padding: 12, backgroundColor: "#176B60", borderRadius: 12, color: "white", fontWeight: "600" },
  dim: { opacity: 0.5 },
});
