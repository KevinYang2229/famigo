import { useState } from "react";
import { Linking, Pressable, Text, View, StyleSheet } from "react-native";
import { colors as C, cardSurface } from "./theme";
import { reminderChoices, type Preferences } from "./reminders";

export function ReminderSettings({
  value,
  save,
  warning,
}: {
  value: Preferences;
  save: (next: Preferences) => void;
  warning: string;
}) {
  const [open, setOpen] = useState(false);
  const labels = { eve: "前一天", day: "當天", event: "行程開始前" };
  return (
    <View style={s.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={s.row}
      >
        <Text style={s.title}>個人待辦提醒</Text>
        <Text style={s.action}>{open ? "收合" : "設定"}</Text>
      </Pressable>
      {!!warning && (
        <Text accessibilityRole="alert" style={s.note}>
          {warning}
        </Text>
      )}
      {open && (
        <>
          <Text style={s.note}>使用台灣時間。設定儲存在這支手機，變更後會重新安排提醒。鎖定畫面不顯示待辦內容。</Text>
          {(["eve", "day", "event"] as const).map((key) => (
            <View key={key} style={{ gap: 6 }}>
              <Text style={s.title}>{labels[key]}</Text>
              <View style={[s.row, { justifyContent: "flex-start", flexWrap: "wrap", gap: 6 }]}>
                {reminderChoices[key].map((option) => {
                  const selected = value[key] === option;
                  const label = option ? (key === "event" ? option + " 分鐘" : option) : "關閉";
                  return (
                    <Pressable
                      key={option}
                      accessibilityLabel={labels[key] + label}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => save({ ...value, [key]: option })}
                      style={[s.choice, selected && { backgroundColor: C.brand }]}
                    >
                      <Text style={[s.action, selected && { color: "white" }]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            style={s.row}
            onPress={() => void Linking.openSettings().catch(() => undefined)}
          >
            <Text style={s.action}>開啟手機通知設定</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: { ...cardSurface, padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  choice: { paddingHorizontal: 10, minHeight: 44, borderRadius: 14, justifyContent: "center", backgroundColor: C.bg },
  title: { fontSize: 16, fontWeight: "700", color: C.ink },
  action: { fontSize: 15, fontWeight: "600", color: C.brand },
  note: { fontSize: 14, lineHeight: 21, color: C.soft },
});
