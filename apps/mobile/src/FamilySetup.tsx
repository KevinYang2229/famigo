import { createContext, useContext, useState } from "react";
import { View, Pressable, Text, TextInput, Alert, StyleSheet } from "react-native";
import { cardSurface, colors as C } from "./theme";
import { memberIcons } from "./memberIcons";
import type { ChildProfile } from "./childProfiles";

export const ChildContext = createContext<ChildProfile[]>([]);
export function ChildPicker({
  value,
  change,
  filter = false,
}: {
  value: string;
  change: (id: string) => void;
  filter?: boolean;
}) {
  const profiles = useContext(ChildContext);
  if (!profiles.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.note}>{filter ? "按孩子查看" : "孩子標記 · 僅此手機"}</Text>
      <View style={s.wrap}>
        {[{ id: "", name: filter ? "全部" : "不指定", icon: "" }, ...profiles].map((p) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: p.id === value }}
            key={p.id}
            onPress={() => change(p.id)}
            style={[s.chip, p.id === value && s.active]}
          >
            <Text style={s.link}>
              {p.icon}
              {p.name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ChildManager({ save }: { save: (next: ChildProfile[]) => boolean }) {
  const profiles = useContext(ChildContext);
  const [editing, edit] = useState<ChildProfile | null>(null);
  const name = editing?.name.trim() ?? "";
  const duplicate = profiles.some((p) => p.id !== editing?.id && p.name === name);
  return (
    <View style={s.card}>
      <Text style={s.heading}>孩子檔案</Text>
      <Text style={s.note}>
        用暱稱區分行程，例如「小熊」。檔案和標記只存在這支手機，不必填真名或學校。待辦內容仍依同步設定處理。
      </Text>
      {profiles.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" disabled={!!editing} style={s.row} onPress={() => edit(p)}>
          <Text style={[s.heading, { flex: 1 }]}>
            {p.icon} {p.name}
          </Text>
          <Text style={s.link}>{p.taskIds.length} 筆 · 編輯</Text>
        </Pressable>
      ))}
      {!editing ? (
        <Pressable
          accessibilityRole="button"
          style={s.chip}
          onPress={() => edit({ id: "", name: "", icon: "🐻", taskIds: [] })}
        >
          <Text style={s.link}>＋ 新增孩子</Text>
        </Pressable>
      ) : (
        <>
          <TextInput
            accessibilityLabel="孩子暱稱"
            placeholder="輸入暱稱"
            maxLength={16}
            value={editing.name}
            onChangeText={(name) => edit({ ...editing, name })}
            style={s.input}
          />
          {duplicate && <Text style={s.note}>已有這個暱稱，請換一個。</Text>}
          <View style={s.wrap}>
            {memberIcons.slice(1).map((icon) => (
              <Pressable
                key={icon}
                accessibilityRole="button"
                accessibilityState={{ selected: editing.icon === icon }}
                style={[s.chip, editing.icon === icon && s.active]}
                onPress={() => edit({ ...editing, icon })}
              >
                <Text style={{ fontSize: 22 }}>{icon}</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.wrap}>
            <Pressable accessibilityRole="button" onPress={() => edit(null)} style={s.chip}>
              <Text style={s.link}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!name || duplicate}
              style={[s.chip, s.active, (!name || duplicate) && { opacity: 0.45 }]}
              onPress={() => {
                const next = editing.id
                  ? profiles.map((p) => (p.id === editing.id ? { ...p, name, icon: editing.icon } : p))
                  : [...profiles, { ...editing, name, id: Date.now().toString(36) }];
                if (save(next)) edit(null);
              }}
            >
              <Text style={s.link}>儲存</Text>
            </Pressable>
            {!!editing.id && (
              <Pressable
                accessibilityRole="button"
                style={s.chip}
                onPress={() =>
                  Alert.alert("刪除孩子檔案？", "只會移除暱稱、角色與標記，原本的待辦都會保留。", [
                    { text: "取消", style: "cancel" },
                    {
                      text: "刪除",
                      style: "destructive",
                      onPress: () => {
                        if (save(profiles.filter((p) => p.id !== editing.id))) edit(null);
                      },
                    },
                  ])
                }
              >
                <Text style={{ color: C.danger }}>刪除檔案</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

export function Welcome({
  connected,
  go,
  close,
}: {
  connected: boolean;
  go: (page: "account" | "family" | "tasks") => void;
  close: () => void;
}) {
  const [step, setStep] = useState(0);
  const steps = [
    {
      title: "一起安排家裡的大小事",
      note: connected
        ? "打開「家庭共享待辦」，邀請家人或輸入邀請碼加入家庭。也可以先為孩子設定暱稱。"
        : "訪客可以先試用個人待辦。登入後，從「家庭」邀請家人、加入家庭或建立孩子檔案。",
      label: connected ? "前往家庭" : "前往登入",
      page: connected ? "family" : "account",
    },
    {
      title: "把通知變成待辦",
      note: "點「整理新通知」，貼上文字或選照片。送出前先遮住個資，核對草稿後再建立待辦。",
      label: "前往待辦",
      page: "tasks",
    },
    {
      title: "選擇適合的提醒時間",
      note: "在「我的」展開「個人待辦提醒」，設定前一天、當天或行程前的提醒。",
      label: "前往我的",
      page: "account",
    },
  ] as const;
  const current = steps[step];
  return (
    <View style={[s.card, { backgroundColor: C.apricot }]}>
      <View style={s.row}>
        <Text style={s.note}>新手指南 · {step + 1} / 3</Text>
        <Pressable accessibilityRole="button" style={s.tap} onPress={close}>
          <Text style={s.link}>略過</Text>
        </Pressable>
      </View>
      <Text style={s.heading}>{current.title}</Text>
      <Text style={s.note}>{current.note}</Text>
      <View style={s.wrap}>
        <Pressable accessibilityRole="button" style={s.chip} onPress={() => go(current.page)}>
          <Text style={s.link}>{current.label}</Text>
        </Pressable>
        {step > 0 && (
          <Pressable accessibilityRole="button" style={s.tap} onPress={() => setStep(step - 1)}>
            <Text style={s.link}>上一步</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" style={s.tap} onPress={() => (step === 2 ? close() : setStep(step + 1))}>
          <Text style={s.link}>{step === 2 ? "完成" : "下一步"}</Text>
        </Pressable>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  card: { ...cardSurface, padding: 16, gap: 10 },
  heading: { fontSize: 18, fontWeight: "700", color: C.ink },
  note: { fontSize: 14, lineHeight: 21, color: C.soft },
  link: { fontSize: 15, color: C.brand, fontWeight: "600" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  tap: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 10,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.bg,
    borderRadius: 14,
    maxWidth: "100%",
  },
  active: { backgroundColor: C.peach, borderWidth: 1, borderColor: C.brand },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.outline,
    minHeight: 48,
    padding: 10,
    color: C.ink,
    fontSize: 16,
  },
});
