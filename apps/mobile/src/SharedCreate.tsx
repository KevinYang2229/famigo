import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import type { NewShared, Directory } from "./sharedTasks";

export function SharedCreate({
  uid,
  family,
  directory,
  disabled,
  save,
}: {
  uid: string;
  family: string;
  directory: Directory;
  disabled: boolean;
  save: (draft: NewShared) => Promise<boolean | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [assignee, select] = useState<string | null>(null);
  const own = uid === family;
  const label = own ? "我的家庭" : "家庭 " + family.slice(-6);
  const choices = [
    { id: null, label: "未指派" },
    { id: uid, label: own ? "我（家庭管理者）" : "我" },
    ...(own ? (directory.memberDetails ?? []) : []).map((m) => ({ id: m.id, label: m.nickname + " · " + m.id.slice(-6) })),
  ];
  function close() {
    setOpen(false);
    setTitle("");
    setDate("");
    select(null);
  }
  if (!open)
    return (
      <Pressable disabled={disabled} accessibilityRole="button" style={s.primary} onPress={() => setOpen(true)}>
        <Text style={s.white}>＋ 新增共享待辦</Text>
      </Pressable>
    );
  return (
    <View style={s.card}>
      <Text style={s.label}>新增至{label}</Text>
      <TextInput
        editable={!disabled}
        style={s.input}
        accessibilityLabel="共享待辦標題"
        placeholder="待辦標題"
        maxLength={500}
        value={title}
        onChangeText={setTitle}
      />
      <TextInput
        editable={!disabled}
        style={s.input}
        accessibilityLabel="日期，選填"
        placeholder="日期（選填 YYYY-MM-DD）"
        autoCorrect={false}
        value={date}
        onChangeText={setDate}
      />
      <Text style={s.label}>負責人</Text>
      <View style={s.wrap}>
        {choices.map((c) => (
          <Pressable
            key={c.id ?? "none"}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: c.id === assignee }}
            style={[s.chip, c.id === assignee && s.primary]}
            onPress={() => select(c.id)}
          >
            <Text style={c.id === assignee ? s.white : s.label}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.note}>所有家庭成員都能查看及勾選。負責人僅供辨識，不會另發通知。</Text>
      <View style={s.wrap}>
        <Pressable accessibilityRole="button" disabled={disabled} style={s.chip} onPress={close}>
          <Text style={s.label}>取消</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={disabled || !title.trim()}
          style={[s.primary, (disabled || !title.trim()) && { opacity: 0.5 }]}
          onPress={async () => {
            if (await save({ action: "create", title: title.trim(), date: date.trim(), assignee })) close();
          }}
        >
          <Text style={s.white}>確認新增</Text>
        </Pressable>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  card: { padding: 14, borderRadius: 16, backgroundColor: "#F2F7F5", gap: 12 },
  primary: { padding: 12, backgroundColor: "#126554", borderRadius: 14, alignItems: "center" },
  chip: { padding: 12, backgroundColor: "#DDEFE9", borderRadius: 14 },
  label: { fontWeight: "600", color: "#154C41", fontSize: 16 },
  white: { color: "white", fontWeight: "600", fontSize: 16 },
  input: {
    backgroundColor: "white",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#B5CBC5",
    color: "#172B29",
    fontSize: 16,
  },
  note: { fontSize: 14, lineHeight: 21, color: "#4A5C59" },
});
