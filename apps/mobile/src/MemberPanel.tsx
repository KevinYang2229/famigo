import { AssignmentPush, clearPushUnless } from "./AssignmentPush";
import { FamilyHome } from "./FamilyHome";
import { colors as C, cardSurface } from "./theme";
import { memberNotice } from "./memberNotice";
import type { MyInput } from "@famigo/contracts/src/poc-client";
import { initial, type Profile } from "./mascotProfile";
import { SharedPanel } from "./SharedPanel";
import { AutoUpload } from "./AutoUpload";
import { SyncPanel } from "./SyncPanel";
import { FamilyChat } from "./FamilyChat";
import type { Draft, Task } from "@famigo/core/src/review";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { createMemberAuth } from "./memberAuth";
import { checkMembership, origin, platformOrigin, type Membership } from "./platform";

const platform = platformOrigin(process.env.EXPO_PUBLIC_FAMIGO_PLATFORM_URL);
const project = origin(process.env.EXPO_PUBLIC_FAMIGO_SUPABASE_URL);
const key = process.env.EXPO_PUBLIC_FAMIGO_SUPABASE_KEY;
const storage = {
  getItem: (k: string) => SecureStore.getItemAsync(k),
  setItem: (k: string, v: string) => SecureStore.setItemAsync(k, v),
  removeItem: (k: string) => SecureStore.deleteItemAsync(k),
};
const auth = platform ? createMemberAuth(project, key, storage) : null;
export async function extractMemberNotice(uid:string,input:MyInput,date:string,consent:boolean,signal:AbortSignal){
  const session=(await auth?.getSession())?.data.session ?? null;
  return memberNotice(platform,uid,session,input,date,consent,signal);
}
const labels = {
  guest: "尚未登入",
  connected: "已連線",
  expired: "登入已過期",
  suspended: "帳號已停權",
  offline: "暫時無法驗證",
};

export function useMembership() {
  const [ready, setReady] = useState(!auth);
  const [verified, setVerified] = useState("");
  const [account, setAccount] = useState("");
  const [uid, setUid] = useState("");
  const [state, setState] = useState<Membership | "guest">("guest");
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(!!auth);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  const epoch = useRef(0);
  const run = useCallback(async (action: "check" | "send" | "verify" | "logout", email = "", code = "") => {
    if (!auth || pending.current) return;
    const ticket = epoch.current;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (action === "logout") {
        await clearPushUnless().catch(()=>undefined);
        const { error } = await auth.signOut({ scope: "local" });
        if (error) throw error;
        setVerified("");
        setUid("");
        setAccount("");
        setState("guest");
        setEmail("");
        setCode("");
        setSent(false);
        return;
      }
      if (action === "send") {
        const { error } = await auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
        if (error) {
          setMessage("無法寄送，請確認會員信箱或稍後再試。");
          return;
        }
        setSent(true);
        setCode("");
        return;
      }
      if (action === "verify") {
        const { data, error } = await auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
        if (error || !data.session) {
          setMessage("驗證碼無效或已過期，請重新確認。");
          return;
        }
        setSent(false);
        setCode("");
        setEmail("");
      }
      const { data, error } = await auth.getSession();
      if (error) {
        setState("offline");
        return;
      }
      if (!data.session) {
        void clearPushUnless().catch(()=>undefined);
        setVerified("");
        setUid("");
        setAccount("");
        setState("guest");
        return;
      }
      const result = await checkMembership(platform, data.session.access_token, data.session.user.id);
      if (ticket !== epoch.current) return;
      void clearPushUnless(result==="connected"||result==="offline"?data.session.user.id:undefined).catch(()=>undefined);
      setAccount(data.session.user.email || data.session.user.id);
      setUid(data.session.user.id);
      if (result === "connected") setVerified(data.session.user.id);
      else if (result !== "offline") setVerified("");
      setState(result);
    } catch {
      if (action === "check" || action === "verify") setState("offline");
      setMessage(action === "logout" ? "登出未完成，請確認網路後重試。" : "暫時無法連線，請稍後再試。");
    } finally {
      pending.current = false;
      setBusy(false);
      setReady(true);
    }
  }, []);
  useEffect(() => {
    if (!auth) return;
    let mounted = true;
    void auth
      .initialize()
      .then(() => {
        if (mounted) void run("check");
      })
      .catch(() => {
        if (mounted) {
          setState("offline");
          setReady(true);
          setBusy(false);
        }
      });
    const {
      data: { subscription },
    } = auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        void clearPushUnless().catch(()=>undefined);
        epoch.current++;
        setVerified("");
        setUid("");
        setAccount("");
        setState("guest");
        setEmail("");
        setCode("");
        setSent(false);
        setExpanded(false);
      }
    });
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void run("check");
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
      sub.remove();
    };
  }, [run]);
  return {
    ready,
    verified,
    account,
    uid,
    state,
    expanded,
    setExpanded,
    busy,
    email,
    setEmail,
    code,
    setCode,
    sent,
    setSent,
    message,
    setMessage,
    run,
  };
}

export function MemberPanel({
  member,
  onMotion,
  profile = initial,
  locked = false,
  section = "account",
  home,
  onAdd,
  tasks,
  onChange,
}: {
  onMotion?: (motion?: "think" | "stream" | "reply") => void;
  profile?: Profile;
  locked?: boolean;
  section?: "account" | "family" | "chat" | "home";
  home?: {active:boolean;today:string};
  member: ReturnType<typeof useMembership>;
  tasks: Task[];
  onChange: (tasks: Task[]) => boolean;
  onAdd: (draft: Draft) => boolean;
}) {
  const {
    account,
    uid,
    state,
    expanded,
    setExpanded,
    busy,
    email,
    setEmail,
    code,
    setCode,
    sent,
    setSent,
    message,
    setMessage,
    run,
  } = member;
  if (!auth) return <Text style={s.note}>尚未設定會員服務，仍可使用本機待辦。</Text>;
  if (section !== "account") {
    if (locked || state !== "connected" || !uid || member.verified !== uid) return null;
    if(section==="home") return home ? <FamilyHome key={uid} auth={auth} uid={uid} base={platform} disabled={busy} {...home}/> : null;
    return (
      <View style={section === "family" ? s.card : {flexGrow:1}}>
        {section === "family" ? (
          <SharedPanel key={"shared" + uid} uid={uid} auth={auth} base={platform} disabled={busy} />
        ) : (
          <FamilyChat
            onMotion={onMotion}
            profile={profile}
            key={uid}
            uid={uid}
            auth={auth}
            base={platform}
            disabled={busy}
            onAdd={onAdd}
          />
        )}
      </View>
    );
  }
  return (
    <View style={s.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={s.row}
        onPress={() => setExpanded(!expanded)}
      >
        <Text style={s.title}>Famigo 會員</Text>
        <Text style={s.badge}>
          {busy ? "處理中…" : labels[state]} {expanded ? "−" : "＋"}
        </Text>
      </Pressable>
      {account && <Text style={s.note}>{account}</Text>}
      {expanded && (
        <>
          <Text style={s.note}>會員待辦依帳號分開保存，登出後隱藏。訪客清單由這支手機共用。整理通知仍需邀請碼。</Text>
          {state === "guest" ? (
            <>
              <TextInput
                accessibilityLabel="會員信箱"
                placeholder="已註冊的電子郵件"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                value={email}
                editable={!sent && !busy}
                onChangeText={setEmail}
                style={s.input}
              />
              {sent && (
                <>
                  <Text style={s.note}>請輸入信件中的一次性驗證碼。</Text>
                  <TextInput
                    accessibilityLabel="登入驗證碼"
                    placeholder="驗證碼"
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    value={code}
                    editable={!busy}
                    onChangeText={setCode}
                    style={s.input}
                  />
                </>
              )}
              <View style={s.actions}>
                <Action
                  disabled={busy || !(sent ? code : email).trim()}
                  label={sent ? "驗證登入" : "寄送登入驗證碼"}
                  onPress={() => void run(sent ? "verify" : "send", email, code)}
                />
                {sent && (
                  <Action
                    disabled={busy}
                    label="重新寄送或變更信箱"
                    onPress={() => {
                      setSent(false);
                      setCode("");
                      setMessage("");
                    }}
                  />
                )}
              </View>
            </>
          ) : (
            <>
              {state === "suspended" && <Text style={s.note}>請聯絡站台管理員。</Text>}
              {state === "expired" && <Text style={s.note}>請登出後重新登入。</Text>}
              <View style={s.actions}>
                <Action disabled={busy} label="重新驗證" onPress={() => void run("check")} />
                <Action disabled={busy} label="登出" onPress={() => void run("logout")} />
              </View>
            </>
          )}
          {!!message && (
            <Text accessibilityRole="alert" style={s.note}>
              {message}
            </Text>
          )}
        </>
      )}
      {!locked && state === "connected" && uid && member.verified === uid && (
        <AssignmentPush key={"push"+uid} uid={uid} auth={auth} disabled={busy}/>
      )}
      {!locked && state === "connected" && uid && member.verified === uid && (
        <AutoUpload
          key={"auto" + uid}
          scope={`member-${uid}`}
          uid={uid}
          account={account}
          auth={auth}
          base={platform}
          tasks={tasks}
          disabled={busy}
        />
      )}
      {!locked && state === "connected" && uid && member.verified === uid && (
        <SyncPanel
          key={"sync" + uid}
          uid={uid}
          account={account}
          auth={auth}
          base={platform}
          tasks={tasks}
          onChange={onChange}
          disabled={busy}
        />
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    ...cardSurface,
    padding: 16,
    gap: 12,
  },
  row: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "space-between",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  title: { fontWeight: "700", fontSize: 16, color: C.ink },
  badge: {
    fontWeight: "600",
    color: C.brand,
    backgroundColor: C.peach,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  input: { minHeight: 48, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.line, color: C.ink },
  note: { fontSize: 14, lineHeight: 22, color: C.soft },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { backgroundColor: C.brand, borderRadius: 12, minHeight: 44, paddingHorizontal: 12, justifyContent: "center" },
  action: { color: "white", fontWeight: "600" },
  dim: { opacity: 0.55 },
});

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, disabled && s.dim]}>
      <Text style={s.action}>{label}</Text>
    </Pressable>
  );
}
