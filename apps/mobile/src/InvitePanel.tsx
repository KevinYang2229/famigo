import { colors as C } from "./theme";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import { invitation, type Action, type Invite } from "./invitation";
export function InvitePanel({
  uid,
  base,
  auth,
  disabled,
  onJoined,
}: {
  uid: string;
  base: string;
  auth: InstanceType<typeof AuthClient>;
  disabled: boolean;
  onJoined: () => void;
}) {
  const [mode, setMode] = useState<"create" | "join" | null>(null);
  const [invite, setInvite] = useState<Invite>();
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const blocked = busy || disabled;
  async function run(input: Action) {
    if (blocked || active.current) return;
    const c = new AbortController();
    active.current = c;
    const timer = setTimeout(() => c.abort(), 15000);
    setBusy(true);
    setMessage("");
    setInvite(undefined);
    try {
      const { data } = await auth.getSession();
      if (c.signal.aborted || data.session?.user.id !== uid) throw Error("請重新登入。");
      const result = await invitation(base, uid, data.session.access_token, c.signal, input);
      if (c.signal.aborted) return;
      if (typeof result === "string") {
        setMode(null);
        setNickname("");
        setCode("");
        setMessage("已加入家庭 " + result.slice(-6) + "。");
        onJoined();
      } else if (result) setInvite(result);
      else setMessage("邀請碼已撤銷。");
    } catch (e) {
      setMessage(e instanceof Error && /^[一-鿿]/.test(e.message) ? e.message : "無法確認結果，請重新載入家庭。");
    } finally {
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
      if (c.signal.aborted) setMessage("連線逾時，請先確認邀請或家庭狀態。");
    }
  }
  return (
    <View style={s.box}>
      <View style={s.row}>
        {(["create", "join"] as const).map((k) => (
          <Pressable
            key={k}
            accessibilityRole="button"
            accessibilityState={{ expanded: mode === k }}
            disabled={blocked}
            style={[s.button, mode === k && s.active]}
            onPress={() => {
              setMode(mode === k ? null : k);
              setMessage("");
              setInvite(undefined);
              setCode("");
              setNickname("");
            }}
          >
            <Text style={mode === k ? s.white : s.label}>{k === "create" ? "邀請成員" : "加入家庭"}</Text>
          </Pressable>
        ))}
      </View>
      {mode === "create" && (
        <>
          <Text style={s.note}>
            邀請對象可查看及修改「我的家庭」雲端待辦。請私下分享，邀請碼自建立起 24 小時內限用一次。
          </Text>
          {invite && (
            <>
              <Text selectable style={s.code}>
                {invite.code}
              </Text>
              <Text style={s.note}>長按複製 · 到期時間 {new Date(invite.expiresAt).toLocaleString()}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={blocked}
                onPress={() => void run({ action: "revoke", code: invite.code })}
              >
                <Text style={s.danger}>撤銷此邀請碼</Text>
              </Pressable>
            </>
          )}
          <Pressable accessibilityRole="button" disabled={blocked} onPress={() => void run({ action: "create" })}>
            <Text style={s.label}>{invite ? "重新查詢或建立" : "取得邀請碼"}</Text>
          </Pressable>
        </>
      )}
      {mode === "join" && (
        <>
          <Text style={s.note}>請使用家庭成員提供的邀請碼。加入後，家庭管理者會看到你的暱稱。</Text>
          <TextInput
            accessibilityLabel="家庭邀請碼"
            editable={!blocked}
            style={s.input}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="貼上家庭邀請碼"
            value={code}
            onChangeText={setCode}
          />
          <TextInput
            accessibilityLabel="家庭暱稱"
            editable={!blocked}
            style={s.input}
            placeholder="你在這個家庭的暱稱（1–32 字）"
            value={nickname}
            onChangeText={setNickname}
          />
          <Pressable
            accessibilityRole="button"
            disabled={blocked}
            onPress={() => void run({ action: "join", code: code.trim(), nickname: nickname.trim() })}
          >
            <Text style={s.label}>確認加入家庭</Text>
          </Pressable>
        </>
      )}
      {busy ? (
        <Text style={s.note}>處理中…</Text>
      ) : (
        !!message && (
          <Text accessibilityRole="alert" style={s.note}>
            {message}
          </Text>
        )
      )}
    </View>
  );
}
const s = StyleSheet.create({
  box: { gap: 10 },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  button: { borderRadius: 14, padding: 12, backgroundColor: C.peach },
  active: { backgroundColor: C.brand },
  label: { color: C.brand, fontWeight: "600", fontSize: 16, paddingVertical: 3 },
  white: { color: "white", fontSize: 16, fontWeight: "600", paddingVertical: 3 },
  note: { color: C.soft, fontSize: 14, lineHeight: 21 },
  code: { padding: 12, borderRadius: 12, backgroundColor: C.bg, color: C.ink, fontSize: 16 },
  danger: { color: C.danger, paddingVertical: 8 },
  input: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.outline, color: C.ink, fontSize: 16 },
});
