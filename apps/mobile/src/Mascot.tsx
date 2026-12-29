import {
  accessories,
  accessoryIds,
  toggleAccessory,
  type Accessory,
  initial,
  names,
  parseProfile,
  displayName,
  welcome,
  type Profile,
  type Skin,
} from "./mascotProfile";
import { Owl } from "./Owl";
import type { Motion } from "./owlMotion";
import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, TextInput, StyleSheet } from "react-native";
import * as SecureStore from "expo-secure-store";
import { workspaceKeys, type Scope } from "./workspace";

export function useMascot(scope: Scope) {
  const key = workspaceKeys(scope).mascot;
  const [profile, setProfile] = useState(initial);
  const [status, setStatus] = useState<"loading" | "ready" | "saving" | "failed" | "saved" | "error">("loading");
  const saving = useRef(false);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    SecureStore.getItemAsync(key)
      .then((raw) => {
        if (live) {
          setProfile(parseProfile(raw));
          setStatus("ready");
        }
      })
      .catch(() => {
        if (live) setStatus("failed");
      });
    return () => {
      live = false;
    };
  }, [key, retry]);
  async function save(next: Profile) {
    if (saving.current || status === "loading" || status === "failed") return;
    saving.current = true;
    setStatus("saving");
    try {
      const value = parseProfile(JSON.stringify(next));
      await SecureStore.setItemAsync(key, JSON.stringify(value));
      setProfile(value);
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      saving.current = false;
    }
  }
  return { profile, status, save, reload: () => refresh((n) => n + 1) };
}

export function Avatar({
  skin,
  items = [],
  active = false,
  motion,
}: {
  items?: Accessory[];
  skin: Skin;
  active?: boolean;
  motion?: Motion;
}) {
  if (skin === "owl") return <Owl items={items} active={active} motion={motion} />;
  const fur = "#D96B33",
    ink = "#203632",
    cream = "#FFF4D9";
  return (
    <View accessible accessibilityLabel={"小狐狸"} style={[s.avatar, { backgroundColor: "#FFE4C5" }]}>
      {([false, true] as const).map((right) => (
        <View
          key={String(right)}
          style={{
            position: "absolute",
            top: 10,
            left: right ? 41 : 11,
            width: 20,
            height: 23,
            borderRadius: 6,
            borderTopLeftRadius: 2,
            backgroundColor: fur,
            transform: [{ rotate: right ? "78deg" : "12deg" }],
          }}
        >
          <View style={{ margin: 4, width: 10, height: 13, backgroundColor: "#FFB287", borderRadius: 4 }} />
        </View>
      ))}
      <View style={{ position: "absolute", top: 17, width: 54, height: 45, borderRadius: 25, backgroundColor: fur }} />
      <View style={{ position: "absolute", top: 40, width: 40, height: 23, borderRadius: 18, backgroundColor: cream }} />
      {[0, 1].map((i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: i ? 36 : 11,
            top: 33,
            width: 25,
            height: 26,
            borderRadius: 14,
            backgroundColor: cream,
            borderColor: ink,
            borderWidth: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              marginTop: 3,
              borderRadius: 6,
              width: 7,
              height: 9,
              backgroundColor: ink,
            }}
          >
            <View style={{ marginLeft: 2, marginTop: 1, width: 3, height: 3, borderRadius: 2, backgroundColor: "white" }} />
          </View>
        </View>
      ))}
      <View
        style={{
          position: "absolute",
          top: 49,
          width: 9,
          height: 9,
          borderRadius: 4,
          backgroundColor: ink,
          transform: [{ rotate: "45deg" }],
        }}
      />
      {[15, 49].map((left) => (
        <View
          key={left}
          style={{ position: "absolute", left, top: 51, width: 8, height: 4, borderRadius: 4, backgroundColor: "#F6A088" }}
        />
      ))}
    </View>
  );
}

export function MascotSettings({ model }: { model: ReturnType<typeof useMascot> }) {
  const { profile, status, save, reload } = model;
  if (status === "loading") return <Text style={s.note}>讀取角色設定中…</Text>;
  if (status === "failed")
    return (
      <Pressable accessibilityRole="button" onPress={reload}>
        <Text style={s.title}>無法讀取角色，點此重試</Text>
      </Pressable>
    );
  return <Editor key={JSON.stringify(profile)} profile={profile} save={save} status={status} />;
}
function Editor({ profile, save, status }: Pick<ReturnType<typeof useMascot>, "profile" | "save" | "status">) {
  const [draft, setDraft] = useState(profile);
  const busy = status === "saving";
  const changed = JSON.stringify(profile) !== JSON.stringify(draft);
  return (
    <View style={s.card}>
      <Text style={s.title}>我的助理角色</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {(["owl", "fox"] as const).map((skin) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: draft.skin === skin }}
            disabled={busy}
            key={skin}
            style={[s.option, draft.skin === skin && s.picked]}
            onPress={() => setDraft({ ...draft, skin })}
          >
            <Avatar skin={skin} items={draft.accessories} />
            <Text style={s.name}>{names[skin]}</Text>
            <Text style={s.note}>{draft.skin === skin ? "✓ 已選取" : "選擇角色"}</Text>
          </Pressable>
        ))}
      </View>
      {draft.skin === "owl" && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={s.name}>貓頭鷹配件</Text>
            <Pressable
              accessibilityRole="button"
              disabled={busy || !draft.accessories.length}
              onPress={() => setDraft({ ...draft, accessories: [] })}
              style={{ paddingVertical: 8, opacity: draft.accessories.length ? 1 : 0.45 }}
            >
              <Text style={s.note}>全部取下</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {accessoryIds.map((id) => {
              const checked = draft.accessories.includes(id);
              return (
                <Pressable
                  key={id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={accessories[id].name}
                  accessibilityState={{ checked, disabled: busy }}
                  disabled={busy}
                  style={[s.chip, checked && s.picked]}
                  onPress={() => setDraft((prev) => ({ ...prev, accessories: toggleAccessory(prev.accessories, id) }))}
                >
                  <Text style={checked ? s.name : s.note}>
                    {checked ? "✓ " : ""}
                    {accessories[id].name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={s.note}>點選配件可試戴或取下。帽子限選一頂，儲存後套用到上方角色。</Text>
        </>
      )}
      <Text style={s.name}>顯示名稱</Text>
      <TextInput
        accessibilityLabel="助理顯示名稱"
        editable={!busy}
        value={draft[draft.skin]}
        onChangeText={(v) => setDraft({ ...draft, [draft.skin]: v })}
        maxLength={24}
        style={s.input}
        placeholder={names[draft.skin]}
      />
      <Text style={s.note}>{welcome(parseProfile(JSON.stringify(draft)))}</Text>
      <Text style={s.note}>留空可恢復預設名稱。角色只影響這支手機的頭像與問候，不改變 AI 回答。</Text>
      {status === "error" && (
        <Text accessibilityRole="alert" style={s.note}>
          儲存失敗，請重試。
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={!changed || busy}
        style={[s.button, !changed && { backgroundColor: "#E4F2EC" }]}
        onPress={() => void save(draft)}
      >
        <Text style={[s.name, changed && { color: "white" }]}>
          {busy ? "儲存中…" : changed ? "儲存角色設定" : "使用中 · " + displayName(profile)}
        </Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  chip: {
    paddingHorizontal: 10,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    flexBasis: "46%",
    flexGrow: 1,
    borderWidth: 2,
    borderColor: "#E1EAE5",
    borderRadius: 14,
  },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: "center", overflow: "hidden" },
  card: { padding: 14, gap: 12, borderRadius: 18, backgroundColor: "white", borderWidth: 1, borderColor: "#D9DED8" },
  option: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    gap: 6,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#EDF1EF",
  },
  picked: { borderColor: "#176B60", backgroundColor: "#F0F9F5" },
  note: { color: "#4A5C59", fontSize: 14, lineHeight: 21 },
  title: { color: "#172B29", fontSize: 18, fontWeight: "700" },
  name: { color: "#176B60", fontSize: 16, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: "#C8DAD3", borderRadius: 12, padding: 12, fontSize: 16, color: "#172B29" },
  button: {
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: "#176B60",
    justifyContent: "center",
    alignItems: "center",
    padding: 10,
  },
});
