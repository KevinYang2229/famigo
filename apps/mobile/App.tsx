/**
 * 計畫 B 第 2 步（docs/poc/B-share-poc-plan.md）：分享進來 → 預覽 → 家長確認後才上傳 → 顯示整理結果。
 * 沿用網頁版 PoC 服務（邀請碼、同意版本、每日上限）。原文與照片不保存；紀錄只印類型，不含內容。
 */
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import { useShareIntent } from "expo-share-intent";
import { classifyShare, shareTypeLog, toPocInput } from "@famigo/contracts/src/share-payload";
import { CONSENT_POINTS, extractMyNotice, taipeiToday, type PocResult } from "@famigo/contracts/src/poc-client";
import { POC_CONSENT_VERSION } from "@famigo/contracts/src/poc-constants";
import { preparePhoto } from "./src/photo";
import { summarize } from "./src/summary";

const ENDPOINT = "https://famigo-demo.vercel.app/api/poc/extract";
const K_INVITE = "famigo.invite";
const K_CONSENT = "famigo.consent";
const C = { brand: "#176B60", bg: "#F7F8F5", ink: "#172B29", soft: "#4A5C59", line: "#D9DED8", warn: "#B45309", warnBg: "#FEF3E2" };

type Phase = { k: "idle" } | { k: "busy" } | { k: "done"; data: PocResult } | { k: "error"; message: string };

export default function App() {
  return (
    <SafeAreaProvider>
      <Home />
    </SafeAreaProvider>
  );
}

function Home() {
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntent({ resetOnBackground: false });
  const share = hasShareIntent ? classifyShare(shareIntent) : null;
  const types = hasShareIntent ? shareTypeLog(shareIntent) : null;

  const [invite, setInvite] = useState("");
  const [savedInvite, setSavedInvite] = useState<string | null>(null);
  const [consented, setConsented] = useState(false);
  const [consentSaved, setConsentSaved] = useState(false);
  const [phase, setPhase] = useState<Phase>({ k: "idle" });

  useEffect(() => {
    void (async () => {
      const inv = await SecureStore.getItemAsync(K_INVITE);
      if (inv) setSavedInvite(inv);
      if ((await SecureStore.getItemAsync(K_CONSENT)) === POC_CONSENT_VERSION) {
        setConsentSaved(true);
        setConsented(true);
      }
    })();
  }, []);

  useEffect(() => {
    // 驗收第 10 項：只記類型（不含內容）
    if (types) console.log("[famigo-share]", JSON.stringify(types));
    setPhase({ k: "idle" });
  }, [hasShareIntent, shareIntent]); // eslint-disable-line react-hooks/exhaustive-deps

  const code = (savedInvite ?? invite).trim();
  const canSend = share && share.kind !== "unsupported" && code.length >= 6 && consented && phase.k !== "busy";

  async function send() {
    if (!share || share.kind === "unsupported") return;
    setPhase({ k: "busy" });
    let input;
    try {
      input = share.kind === "image" ? toPocInput(share, await preparePhoto(share.path)) : toPocInput(share);
    } catch {
      setPhase({ k: "error", message: "這張照片太大或無法讀取，請換一張再試。" });
      return;
    }
    const r = await extractMyNotice({ invite: code, input, referenceDate: taipeiToday() }, fetch, ENDPOINT);
    if (!r.ok) {
      if (r.invalidInvite) {
        await SecureStore.deleteItemAsync(K_INVITE);
        setSavedInvite(null);
      }
      setPhase({ k: "error", message: r.message });
      return;
    }
    if (!savedInvite) {
      await SecureStore.setItemAsync(K_INVITE, code);
      setSavedInvite(code);
    }
    if (!consentSaved) {
      await SecureStore.setItemAsync(K_CONSENT, POC_CONSENT_VERSION);
      setConsentSaved(true);
    }
    setPhase({ k: "done", data: r.data });
  }

  function clear() {
    resetShareIntent();
    setPhase({ k: "idle" });
  }

  return (
    <SafeAreaView style={s.page}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.brand}>Famigo</Text>
        <Text style={s.title}>分享測試版</Text>

        {!share && !error && (
          <Text style={s.p}>在 LINE 或「照片」裡選一則通知，按「分享」，再選 Famigo。內容會先顯示在這裡，你按「整理這則通知」才會送出。</Text>
        )}
        {error ? <Text style={[s.p, { color: C.warn }]}>沒辦法讀取分享的內容：{String(error)}</Text> : null}

        {share?.kind === "text" && (
          <View style={s.card}>
            <Text style={s.label}>收到文字{share.truncated ? "（太長，只保留前 20000 字）" : ""}</Text>
            <Text style={s.text} numberOfLines={phase.k === "done" ? 4 : undefined}>
              {share.text}
            </Text>
          </View>
        )}
        {share?.kind === "image" && (
          <View style={s.card}>
            <Text style={s.label}>收到一張照片</Text>
            <Image source={{ uri: share.path }} style={[s.photo, phase.k === "done" && { height: 160 }]} resizeMode="contain" accessibilityLabel="分享進來的照片" />
          </View>
        )}
        {share?.kind === "unsupported" && (
          <Text style={[s.p, { color: C.warn }]}>{share.reason === "empty" ? "分享的內容是空的。" : "目前只能分享文字或照片。"}</Text>
        )}
        {types && <Text style={s.small}>收到的類型：{[types.hasText && "文字", types.hasUrl && "網址", ...types.mimeTypes].filter(Boolean).join("、") || "無"}</Text>}

        {share && share.kind !== "unsupported" && phase.k !== "done" && (
          <>
            {!savedInvite && (
              <View style={s.card}>
                <Text style={s.label}>邀請碼</Text>
                <TextInput value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} placeholder="輸入收到的邀請碼" style={s.input} accessibilityLabel="邀請碼" />
              </View>
            )}
            {!consentSaved && (
              <View style={s.card}>
                <Text style={s.label}>送出前請先了解</Text>
                {CONSENT_POINTS.map((p) => (
                  <Text key={p} style={s.text}>
                    • {p}
                  </Text>
                ))}
                <View style={s.row}>
                  <Switch value={consented} onValueChange={setConsented} trackColor={{ true: C.brand }} accessibilityLabel="我已了解並同意" />
                  <Text style={s.text}>我已了解並同意</Text>
                </View>
              </View>
            )}
            <Pressable accessibilityRole="button" disabled={!canSend} onPress={send} style={({ pressed }) => [s.primary, !canSend && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}>
              <Text style={s.primaryText}>整理這則通知</Text>
            </Pressable>
          </>
        )}

        {phase.k === "busy" && (
          <View style={s.row}>
            <ActivityIndicator color={C.brand} />
            <Text style={s.p}>整理中，大約 5～10 秒…</Text>
          </View>
        )}
        {phase.k === "error" && (
          <Text style={[s.p, { color: C.warn }]} accessibilityRole="alert">
            {phase.message}
          </Text>
        )}
        {phase.k === "done" && <Result data={phase.data} />}

        {share && (
          <Pressable accessibilityRole="button" onPress={clear} style={({ pressed }) => [s.btn, pressed && { opacity: 0.8 }]}>
            <Text style={s.btnText}>{phase.k === "done" ? "完成" : "取消"}</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Result({ data }: { data: PocResult }) {
  const { scam, items } = summarize(data.result);
  return (
    <View style={{ gap: 12 }}>
      {scam && (
        <View style={[s.card, { backgroundColor: C.warnBg, borderColor: C.warn }]} accessibilityRole="alert">
          <Text style={[s.label, { color: C.warn }]}>這則訊息疑似詐騙</Text>
          <Text style={s.text}>不要點裡面的連結或付款。請改用官方 App、官網或電話查證。</Text>
        </View>
      )}
      {data.quality === "low" && <Text style={[s.p, { color: C.warn }]}>照片有些地方看不清楚，請對照原文確認。</Text>}
      {!scam && items.length === 0 && <Text style={s.p}>這則通知沒有需要處理的事。</Text>}
      {items.map((it, i) => (
        <View key={i} style={s.card}>
          <Text style={s.label}>
            {it.typeLabel}
            {it.review ? "・請確認" : ""}
          </Text>
          <Text style={s.itemTitle}>{it.title}</Text>
          {it.lines.map((l) => (
            <Text key={l} style={s.text}>
              {l}
            </Text>
          ))}
          {it.tags.length > 0 && (
            <View style={s.tags}>
              {it.tags.map((t) => (
                <Text key={t} style={s.tag}>
                  {t}
                </Text>
              ))}
            </View>
          )}
        </View>
      ))}
      <Text style={s.small}>這次花費約 NT${data.usage.costNtd.toFixed(2)}。結果可能有誤，請對照原文確認。</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  body: { padding: 24, gap: 16 },
  brand: { color: C.brand, fontSize: 22, fontWeight: "700" },
  title: { color: C.ink, fontSize: 28, fontWeight: "700" },
  p: { color: C.soft, fontSize: 17, lineHeight: 26, flexShrink: 1 },
  small: { color: C.soft, fontSize: 14 },
  card: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 8 },
  label: { color: C.soft, fontSize: 15, fontWeight: "600" },
  text: { color: C.ink, fontSize: 17, lineHeight: 26, flexShrink: 1 },
  itemTitle: { color: C.ink, fontSize: 19, fontWeight: "700" },
  photo: { width: "100%", height: 360, borderRadius: 8, backgroundColor: C.bg },
  input: { minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, fontSize: 17, color: C.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { backgroundColor: C.bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, fontSize: 16, color: C.ink, overflow: "hidden" },
  primary: { minHeight: 52, borderRadius: 26, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  btn: { minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: C.brand, alignItems: "center", justifyContent: "center" },
  btnText: { color: C.brand, fontSize: 17, fontWeight: "600" },
});
