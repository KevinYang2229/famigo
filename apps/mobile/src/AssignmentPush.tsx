import Constants from "expo-constants";
import { AndroidImportance, getExpoPushTokenAsync, setNotificationChannelAsync } from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useState } from "react";
import { Platform, View, Text, Pressable, StyleSheet } from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import { colors as C } from "./theme";
import { ensurePermission } from "./notify";
import { pushApi, type Registration } from "./pushApi";

const project = process.env.EXPO_PUBLIC_FAMIGO_SUPABASE_URL ?? "";
const client = pushApi(project, process.env.EXPO_PUBLIC_FAMIGO_SUPABASE_KEY ?? "");
const storageKey = "famigo.push." + project.replace(/[^a-z0-9.-]/gi, "-");
const projectId = Constants.expoConfig?.extra?.eas?.projectId;
function current(): Registration | null {
  try {
    return JSON.parse(SecureStore.getItem(storageKey) ?? "null");
  } catch {
    return null;
  }
}
let queue = Promise.resolve();
function serialize(action: () => Promise<void>) {
  const result = queue.then(action);
  queue = result.catch(() => undefined);
  return result;
}
async function remove(link: Registration) {
  SecureStore.setItem(storageKey, JSON.stringify({ ...link, removing: true }));
  await client.revoke(link.id);
  await SecureStore.deleteItemAsync(storageKey);
}
export function clearPushUnless(uid?: string) {
  return serialize(async () => {
    const link = current();
    if (link && (link.uid !== uid || link.removing)) await remove(link);
  });
}
type Props = { uid: string; auth: InstanceType<typeof AuthClient>; disabled: boolean };
export function AssignmentPush({ uid, auth, disabled }: Props) {
  const [link, setLink] = useState(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [now, updateTime] = useState(() => Date.now());
  const enabled = link?.uid === uid && link.until > now && !link.removing;
  async function toggle() {
    if (busy || disabled) return;
    setBusy(true);
    setMessage("");
    try {
      if (enabled || link?.removing) {
        await clearPushUnless();
        setMessage("已關閉此裝置的家庭推播。");
      } else {
        if (Platform.OS === "android")
          await setNotificationChannelAsync("family-assignments", {
            name: "家庭指派",
            importance: AndroidImportance.DEFAULT,
          });
        if (!(await ensurePermission())) {
          setMessage("請先在手機設定允許通知。");
          return;
        }
        const token = await getExpoPushTokenAsync({ projectId });
        await serialize(async () => {
          const {
            data: { session },
          } = await auth.getSession();
          if (session?.user.id !== uid) throw Error("Session changed");
          const old = current();
          if (old) await remove(old);
          const registration = await client.register(uid, session, token.data);
          try {
            SecureStore.setItem(storageKey, JSON.stringify(registration));
          } catch {
            await client.revoke(registration.id);
            throw Error("Storage failed");
          }
        });
        setMessage("已註冊此裝置，30 天後請重新開啟。");
      }
    } catch {
      setMessage(enabled || link?.removing ? "尚未完成停用，連線後請重試。" : "無法註冊，請確認網路與推播設定。");
    } finally {
      updateTime(Date.now());
      setLink(current());
      setBusy(false);
    }
  }
  return (
    <View style={s.box}>
      <Text style={s.title}>家庭指派推播</Text>
      <Text style={s.note}>
        開啟後會向 Expo 和 Famigo 註冊此裝置，家人指派待辦時只顯示一般提示，不含姓名與待辦內容。
      </Text>
      {!projectId && !link ? (
        <Text style={s.note}>此版本尚未設定遠端推播，個人待辦提醒仍可使用。</Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy || disabled}
          onPress={() => void toggle()}
          style={s.button}
        >
          <Text style={s.label}>
            {busy ? "處理中…" : link?.removing ? "重試停用" : enabled ? "關閉家庭推播" : "開啟家庭推播"}
          </Text>
        </Pressable>
      )}
      {!!message && (
        <Text accessibilityRole="alert" style={s.note}>
          {message}
        </Text>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  box: { gap: 8, paddingVertical: 12, borderTopWidth: 1, borderColor: C.line },
  title: { fontSize: 16, fontWeight: "700", color: C.ink },
  note: { fontSize: 14, lineHeight: 21, color: C.soft },
  button: { minHeight: 46, backgroundColor: C.peach, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 16, fontWeight: "600", color: C.brand },
});
