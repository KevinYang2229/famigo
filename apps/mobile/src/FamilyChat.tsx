import { fetch as streamFetch } from "expo/fetch";
import { Avatar } from "./Mascot";
import { colors as C } from "./theme";
import { DayBanner } from "./DayBanner";
import Ionicons from "@expo/vector-icons/Ionicons";
import { displayName, type Profile } from "./mascotProfile";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  ActivityIndicator,
  Keyboard,
  Alert,
  Pressable,
  Text,
  TextInput,
  View,
  StyleSheet,
} from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import { taipeiToday } from "@famigo/contracts/src/poc-client";
import type { Draft } from "@famigo/core/src/review";
import { sharedRequest } from "./sharedTasks";
import { askAgent, chatSpaces, type ChatSpace, localDraft, type Turn, type Candidate } from "./familyAgent";
const errors: Record<number, string> = {
  400: "請檢查提問內容。",
  401: "登入已過期，請重新驗證會員。",
  403: "無法使用這個空間，請重新驗證會員。",
  413: "問題過長，請縮短內容。",
  429: "今日次數或本月用量已達上限。",
  503: "助理尚未就緒，請稍後再試。",
};
type ChatProps = {
  onMotion?: (motion?: "think" | "stream" | "reply") => void;
  profile: Profile;
  auth: InstanceType<typeof AuthClient>;
  uid: string;
  base: string;
  onAdd: (draft: Draft) => boolean;
  disabled: boolean;
};
export function FamilyChat(props: ChatProps) {
  const { uid, auth, base, disabled } = props;
  const [space, setSpace] = useState(() => chatSpaces(uid)[0]);
  const [options, setOptions] = useState<ChatSpace[]>();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [version, reset] = useState(0);
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => () => lookup.current?.abort(), []);
  function invalidate() {
    lookup.current?.abort();
    lookup.current = null;
    setOptions(undefined);
    setSpace(chatSpaces(uid)[0]);
    reset((n) => n + 1);
    setNotice("無法確認原本的查詢權限，對話已清除。請重新確認家庭與登入狀態。");
  }
  async function choose() {
    if (options) {
      setOptions(undefined);
      return;
    }
    if (lookup.current || disabled) return;
    const c = new AbortController();
    lookup.current = c;
    setNotice("");
    setLoading(true);
    const timer = setTimeout(() => c.abort(), 15000);
    try {
      const {
        data: { session },
      } = await auth.getSession();
      if (c.signal.aborted) throw Error();
      if (session?.user.id !== uid) {
        invalidate();
        return;
      }
      const result = await sharedRequest(base, uid, session.access_token, c.signal);
      if (Array.isArray(result) || c.signal.aborted) throw Error();
      const choices = chatSpaces(uid, result);
      if (!choices.some((choice) => choice.family === space.family)) {
        invalidate();
        return;
      }
      setOptions(choices);
    } catch {
      if (lookup.current !== c) return;
      if (!c.signal.aborted) setNotice("無法取得家庭清單，請再試一次。");
      else setNotice("家庭清單載入已中止，請再試一次。");
    } finally {
      clearTimeout(timer);
      lookup.current = null;
      setLoading(false);
    }
  }
  function change(next: ChatSpace) {
    if (next.family === space.family) {
      setOptions(undefined);
      return;
    }
    Alert.alert(
      "切換到「" + next.label + "」？",
      "會停止目前的提問，並清除輸入內容、對話與未確認草稿。已送出的提問仍可能扣次。",
      [
        { text: "取消", style: "cancel" },
        {
          text: "切換家庭",
          onPress: () => {
            setOptions(undefined);
            setNotice("");
            setSpace(next);
          },
        },
      ],
    );
  }
  return (
    <View style={s.box}>
      <Pressable
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityState={{ expanded: !!options, busy: loading }}
        onPress={() => void choose()}
        style={s.scope}
      >
        <Ionicons name="people-outline" size={20} color={C.brand} />
        <Text style={[s.heading, { flex: 1 }]} numberOfLines={2}>
          {space.label}
        </Text>
        <Text style={{ color: C.brand, fontWeight: "600" }}>{loading ? "載入中…" : options ? "收合" : "切換家庭"}</Text>
      </Pressable>
      {!!notice && (
        <Text accessibilityRole="alert" style={s.note}>
          {notice}
        </Text>
      )}
      {options && (
        <View style={s.choices}>
          {options.map((option) => (
            <Pressable
              key={option.family}
              accessibilityRole="button"
              accessibilityState={{ selected: option.family === space.family }}
              disabled={disabled}
              onPress={() => change(option)}
              style={s.scope}
            >
              <Text style={[s.answer, { flex: 1 }]}>{option.label}</Text>
              {option.family === space.family && <Ionicons name="checkmark-circle" color={C.leaf} size={22} />}
            </Pressable>
          ))}
          {options.length === 1 && (
            <Text style={s.note}>目前只有我的家庭。可到「家庭 → 家庭共享待辦」加入其他家庭。</Text>
          )}
        </View>
      )}
      <Conversation
        key={space.family + ":" + version}
        {...props}
        space={space}
        invalidate={invalidate}
        disabled={disabled || loading || !!options}
      />
    </View>
  );
}
function Conversation({
  auth,
  uid,
  base,
  onMotion,
  onAdd,
  profile,
  disabled,
  space,
  invalidate,
}: ChatProps & { space: ChatSpace; invalidate: () => void }) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<Turn[]>([]);
  const [drafts, setDrafts] = useState<Candidate[]>([]);
  useEffect(() => () => onMotion?.(), [onMotion]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [sequence, nextSequence] = useState(0);
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState(false);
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
    Keyboard.dismiss();
    nextSequence((n) => n + 1);
    setPreview("");
    let answered = false;
    onMotion?.("think");
    setBusy(true);
    setMessage("");
    const timer = setTimeout(() => control.abort(), 100000);
    try {
      const { data } = await auth.getSession();
      if (control.signal.aborted) return;
      if (!data.session || data.session.user.id !== uid) {
        invalidate();
        return;
      }
      const result = await askAgent(
        base,
        data.session,
        input,
        taipeiToday(),
        history,
        control.signal,
        streamFetch,
        space,
        (text) => {
          if (active.current !== control || control.signal.aborted) return;
          setPreview(text);
          if (text) onMotion?.("stream");
        },
      );
      if (control.signal.aborted) return;
      if (typeof result === "number") {
        if (result === 401 || result === 403) {
          invalidate();
          return;
        }
        setMessage(errors[result] || "無法取得回覆，請稍後再試。");
        return;
      }
      answered = true;
      setInput("");
      setHistory([...history, { family: space.family, question: input.trim(), answer: result.reply }].slice(-6));
      setDrafts(result.drafts);
      setMessage("已回覆 · 今日剩餘 " + result.remaining + " 次");
    } catch {
      setMessage("連線失敗，問題已保留。");
    } finally {
      clearTimeout(timer);
      if (control.signal.aborted) setMessage("提問已中止，可能仍會扣除次數。");
      if (active.current === control) onMotion?.(answered && !control.signal.aborted ? "reply" : undefined);
      active.current = null;
      setBusy(false);
      setPreview("");
    }
  }
  return (
    <View style={s.box}>
      {!history.length && !busy ? (
        <>
          <DayBanner
            profile={profile}
            caption="AI 家庭助理"
            title="今天想做什麼？"
            detail={"我是" + displayName(profile) + "，陪你一起安排。"}
          />
          {!input && !busy && (
            <>
              <Text style={s.heading}>一起看看家裡的安排</Text>
              {(
                [
                  ["sunny-outline", "明天全家有哪些行程？", "#FDF0D6", "#995507"],
                  ["calendar-outline", "這週有哪些重要行程？", C.sage, C.leaf],
                  ["wallet-outline", "有哪些費用還沒繳？", "#EBE7F9", "#67549A"],
                ] as const
              ).map(([icon, question, bg, color]) => (
                <Pressable
                  key={question}
                  accessibilityRole="button"
                  accessibilityHint="填入問題，確認後再送出"
                  onPress={() => setInput(question)}
                  style={({ pressed }) => [s.prompt, pressed && s.dim]}
                >
                  <View style={[s.symbol, { backgroundColor: bg }]}>
                    <Ionicons name={icon} size={21} color={color} />
                  </View>
                  <Text style={[s.answer, { flex: 1 }]}>{question}</Text>
                  <Ionicons
                    name="arrow-up-outline"
                    size={18}
                    color={C.soft}
                    style={{ transform: [{ rotate: "45deg" }] }}
                  />
                </Pressable>
              ))}
            </>
          )}
        </>
      ) : (
        <Text style={s.heading}>{displayName(profile)} · AI 家庭助理</Text>
      )}
      {history.map((turn, i) => (
        <View key={i} style={s.group}>
          <View style={s.user}>
            <Text style={s.question}>{turn.question}</Text>
          </View>
          <Bubble key={sequence - history.length + i + (busy ? 0 : 1)} newest={!busy && i === history.length - 1}>
            <Text selectable style={s.answer}>
              {turn.answer}
            </Text>
          </Bubble>
        </View>
      ))}
      {busy && (
        <View style={s.group}>
          <Bubble newest sent>
            <Text style={s.question}>{input.trim()}</Text>
          </Bubble>
          <View style={s.response}>
            <View style={s.progress}>
              <View pointerEvents="none" style={s.avatar}>
                <View style={{ transform: [{ scale: 0.58 }] }}>
                  <Avatar skin={profile.skin} items={profile.accessories} active motion={preview ? "reply" : "think"} />
                </View>
              </View>
              <Text accessibilityLiveRegion="polite" style={s.status}>
                {preview ? "正在回覆…" : "正在思考…"}
              </Text>
              <ActivityIndicator size="small" color={C.brand} />
            </View>
            {!!preview && <Text style={s.answer}>{preview}</Text>}
          </View>
        </View>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={s.note}>
          {message}
        </Text>
      )}
      {!!drafts.length && (
        <Text style={s.note}>
          請核對後逐筆加入自己的手機清單。負責人僅供參考。啟用自動上傳後，確認加入的待辦會同步到「我的家庭」。
        </Text>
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
        <View style={{ marginTop: "auto", gap: 10 }}>
          {!!history.length && !busy && (
            <View style={{ alignSelf: "flex-end" }}>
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
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: details }}
            onPress={() => setDetails(!details)}
            style={{ flexDirection: "row", gap: 8, minHeight: 44 }}
          >
            <Ionicons name="information-circle-outline" size={18} color={C.soft} />
            <Text style={[s.note, { flex: 1 }]}>
              AI 可查所選家庭最新 100 筆雲端待辦。送出問題及最近 6 輪對話會扣額度。
              {details
                ? "查詢可能包含待辦名稱、日期、負責人與完成狀態。手機未同步的待辦與孩子標記不會隨查詢傳送。切換家庭、編輯待辦、整理通知或登出會清除對話。 收合"
                : " 更多"}
            </Text>
          </Pressable>
          <View style={s.composer}>
            <TextInput
              accessibilityLabel="詢問家庭助理"
              placeholder={busy ? "正在處理，點右側可停止" : "今天需要什麼協助？"}
              multiline
              maxLength={4000}
              style={s.input}
              editable={!busy}
              value={busy ? "" : input}
              onChangeText={setInput}
            />
            <Pressable
              accessibilityRole="button"
              disabled={!busy && (disabled || !input.trim())}
              onPress={() => (busy ? active.current?.abort() : void send())}
              accessibilityLabel={busy ? "停止提問" : "送出提問"}
              style={({ pressed }) => [
                s.send,
                busy && { backgroundColor: C.leaf },
                !busy && (!input.trim() || disabled) && s.dim,
                pressed && { transform: [{ scale: 0.91 }] },
              ]}
            >
              <Ionicons name={busy ? "stop" : "arrow-up"} color="white" size={22} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
function Bubble({ children, newest, sent = false }: { children: React.ReactNode; newest: boolean; sent?: boolean }) {
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!newest) return;
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!live || reduced) return;
        progress.setValue(0);
        Animated.timing(progress, { toValue: 1, duration: 230, useNativeDriver: true, isInteraction: false }).start();
      })
      .catch(() => undefined);
    return () => {
      live = false;
      progress.stopAnimation();
      progress.setValue(1);
    };
  }, [newest, progress]);
  return (
    <Animated.View
      style={[
        sent ? s.user : s.response,
        {
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
const s = StyleSheet.create({
  scope: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: C.peach,
    borderRadius: 16,
  },
  choices: { gap: 8 },
  box: { flexGrow: 1, gap: 14 },
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.surface,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.line,
  },
  symbol: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    padding: 7,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: C.outline,
    backgroundColor: C.surface,
  },
  bar: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  heading: { fontSize: 16, fontWeight: "700", color: C.ink },
  link: { color: C.brand, fontWeight: "600", paddingVertical: 12 },
  note: { fontSize: 14, lineHeight: 21, color: C.soft },
  group: { gap: 10 },
  avatar: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  progress: { flexDirection: "row", alignItems: "center", gap: 10 },
  status: { fontSize: 16, fontWeight: "600", color: C.brand },
  response: {
    alignSelf: "flex-start",
    maxWidth: "96%",
    padding: 14,
    gap: 8,
    backgroundColor: C.surface,
    borderRadius: 18,
    borderTopLeftRadius: 5,
    borderWidth: 1,
    borderColor: C.line,
  },
  question: { color: C.ink, fontSize: 16, lineHeight: 24 },
  user: {
    alignSelf: "flex-end",
    backgroundColor: C.peach,
    maxWidth: "92%",
    borderBottomRightRadius: 5,
    padding: 12,
    borderRadius: 14,
  },
  answer: { fontSize: 16, lineHeight: 25, color: C.ink },
  draft: { backgroundColor: C.bg, borderRadius: 12, padding: 12, gap: 6 },
  input: { flex: 1, fontSize: 16, minHeight: 44, maxHeight: 150, padding: 11, color: C.ink },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  dim: { opacity: 0.5 },
});
