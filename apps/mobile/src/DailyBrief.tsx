import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fetch as streamFetch } from "expo/fetch";
import { taipeiToday } from "@famigo/contracts/src/poc-client";
import type { AuthClient } from "@supabase/auth-js";
import type { ChatSpace } from "./familyAgent";
import { dailyQuestion, requestBrief } from "./briefRequest";
import { cardSurface, colors as C } from "./theme";

type Props = {
  base: string;
  space: ChatSpace;
  auth: InstanceType<typeof AuthClient>;
  today: string;
  disabled: boolean;
};
export function DailyBrief(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="預覽問題，確認後再送出"
        disabled={props.disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [s.entry, (pressed || props.disabled) && s.dim]}
      >
        <Ionicons name="sparkles" size={18} color={C.brand} />
        <Text style={s.link}>請 AI 整理今明安排</Text>
        <Ionicons name="chevron-forward" size={17} color={C.brand} />
      </Pressable>
      {open && <BriefSheet {...props} close={() => setOpen(false)} />}
    </>
  );
}
function BriefSheet({ space, base, auth, today, disabled, close }: Props & { close: () => void }) {
  const [question, edit] = useState(() => dailyQuestion(today));
  const [busy, setBusy] = useState(false);
  const [answer, show] = useState("");
  const [remaining, setRemaining] = useState<number>();
  const [error, warn] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  function stop() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    show("");
    warn("已停止，問題已保留。已開始的提問仍可能扣次。");
  }
  async function send() {
    if (disabled || active.current || !question.trim()) return;
    if (taipeiToday() !== today) {
      warn("日期已變更，請重新開啟摘要。");
      return;
    }
    Keyboard.dismiss();
    const controller = new AbortController();
    active.current = controller;
    const timer = setTimeout(() => controller.abort(), 100000);
    setBusy(true);
    warn("");
    show("");
    setRemaining(undefined);
    try {
      const {
        data: { session },
      } = await auth.getSession();
      if (controller.signal.aborted) throw Error();
      const result = await requestBrief(
        base,
        space,
        session,
        question,
        today,
        controller.signal,
        streamFetch,
        (text) => {
          if (active.current === controller && !controller.signal.aborted) show(text);
        },
      );
      if (controller.signal.aborted) throw Error();
      if (typeof result === "number") {
        show("");
        warn(
          result === 401 || result === 403
            ? "無法確認家庭權限，請關閉並重新整理家庭。"
            : result === 429
              ? "提問額度已用完。"
              : "無法完成摘要，請稍後再試。",
        );
        return;
      }
      show(result.reply);
      setRemaining(result.remaining);
    } catch {
      if (active.current === controller) {
        show("");
        warn(controller.signal.aborted ? "等待逾時，請稍後再試。" : "連線中斷，問題已保留。");
      }
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  const leave = () => {
    active.current?.abort();
    active.current = null;
    close();
  };
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={leave}>
      <SafeAreaProvider>
        <SafeAreaView style={s.page}>
          <View style={s.top}>
            <Text style={s.title}>每日智慧摘要</Text>
            <Pressable accessibilityRole="button" onPress={leave} style={s.close}>
              <Text style={s.link}>{busy ? "停止並關閉" : "關閉"}</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={s.body}
          >
            <View style={s.hero}>
              <Text style={s.link}>
                {space.label} · {today}
              </Text>
              <Text style={s.heading}>今天先做什麼，明天要帶什麼？</Text>
            </View>
            {remaining === undefined && !busy && (
              <>
                <Text style={s.heading}>確認要問的內容</Text>
                <TextInput
                  accessibilityLabel="摘要問題"
                  multiline
                  maxLength={4000}
                  value={question}
                  onChangeText={edit}
                  style={s.input}
                />
                <Text style={s.note}>
                  按送出後，AI 可查詢此家庭最新 100
                  筆雲端待辦，包含名稱、日期、負責人與完成狀態。會使用提問額度，中途停止仍可能扣次。
                </Text>
                <Text style={s.note}>不帶入其他對話、手機待辦或孩子標記。摘要只供查看。</Text>
              </>
            )}
            {busy && (
              <View style={s.entry}>
                <ActivityIndicator color={C.brand} />
                <Text accessibilityLiveRegion="polite" style={s.link}>
                  {answer ? "正在回覆…" : "正在整理家庭待辦…"}
                </Text>
              </View>
            )}
            {!!answer && (
              <View style={s.result}>
                <Text selectable style={s.text}>
                  {answer}
                </Text>
              </View>
            )}
            {!!error && (
              <Text accessibilityRole="alert" style={[s.note, { color: C.danger }]}>
                {error}
              </Text>
            )}
            {remaining !== undefined ? (
              <Text style={s.note}>今日剩餘 {remaining} 次。請與家庭清單核對，關閉後不保留摘要。</Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={!busy && (disabled || !question.trim())}
                onPress={busy ? stop : () => void send()}
                style={({ pressed }) => [s.send, (pressed || (!busy && (disabled || !question.trim()))) && s.dim]}
              >
                <Text style={s.white}>{busy ? "停止" : "送出並整理"}</Text>
              </Pressable>
            )}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
const s = StyleSheet.create({
  page: { backgroundColor: C.bg, flex: 1 },
  body: { padding: 20, gap: 16, paddingBottom: 48 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  close: { minHeight: 44, justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "800", color: C.ink, flexShrink: 1 },
  heading: { fontSize: 18, fontWeight: "700", color: C.ink },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: C.peach,
    padding: 10,
  },
  hero: { padding: 18, gap: 8, borderRadius: 18, backgroundColor: C.apricot },
  link: { fontSize: 15, fontWeight: "600", color: C.brand, flexShrink: 1 },
  text: { fontSize: 17, lineHeight: 27, color: C.ink },
  note: { fontSize: 14, lineHeight: 22, color: C.soft },
  input: {
    minHeight: 155,
    backgroundColor: C.surface,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.outline,
    color: C.ink,
    fontSize: 16,
    lineHeight: 25,
    textAlignVertical: "top",
  },
  result: { ...cardSurface, padding: 16 },
  send: { minHeight: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: C.brand },
  white: { fontSize: 17, fontWeight: "700", color: "white" },
  dim: { opacity: 0.5 },
});
