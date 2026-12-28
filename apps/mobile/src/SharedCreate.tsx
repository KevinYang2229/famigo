import type { CloudTask } from "./taskSync";
import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import type { NewShared, Directory } from "./sharedTasks";

export function SharedCreate({
  uid,
  family,
  directory,
  disabled,
  save,
  original,
}: {
  uid: string;
  family: string;
  directory: Directory;
  disabled: boolean;
  original?: CloudTask;
  save: (draft: NewShared) => Promise<boolean | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(original?.title ?? "");
  const [date, setDate] = useState(original?.date ?? "");
  const [assignee, select] = useState<string | null>(original ? "keep" : null);
  const [deleting, setDeleting] = useState(false);
  const own = uid === family;
  const label = own ? "我的家庭" : "家庭 " + family.slice(-6);
  const choices = [
    ...(original ? [{ id: "keep", label: "保留：" + (original.owner || "未指派") }] : []),
    { id: null, label: "未指派" },
    { id: uid, label: own ? "我（家庭管理者）" : "我" },
    ...(own ? (directory.memberDetails ?? []) : []).map((m) => ({ id: m.id, label: m.nickname + " · " + m.id.slice(-6) })),
  ];
  function close() {
    setOpen(false);
    setDeleting(false);
    setTitle(original?.title ?? "");
    setDate(original?.date ?? "");
    select(original ? "keep" : null);
  }
  if (original && deleting)
    return (
      <View style={s.card}>
        <Text style={s.label}>
          從{label}刪除「{original.title}」？
        </Text>
        <Text style={s.note}>所有成員都會失去這筆雲端待辦，刪除後無法復原。</Text>
        <View style={s.wrap}>
          <Pressable disabled={disabled} accessibilityRole="button" style={s.chip} onPress={close}>
            <Text style={s.label}>取消</Text>
          </Pressable>
          <Pressable
            disabled={disabled}
            accessibilityRole="button"
            style={s.chip}
            onPress={async () => {
              if (await save({ action: "delete", original })) close();
            }}
          >
            <Text style={s.danger}>確認刪除</Text>
          </Pressable>
        </View>
      </View>
    );
  if (original && !open)
    return (
      <View style={s.wrap}>
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={"編輯 " + original.title}
          style={s.chip}
          onPress={() => setOpen(true)}
        >
          <Text style={s.label}>編輯</Text>
        </Pressable>
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={"刪除 " + original.title}
          style={s.chip}
          onPress={() => setDeleting(true)}
        >
          <Text style={s.danger}>刪除</Text>
        </Pressable>
      </View>
    );
  if (!open)
    return (
      <Pressable disabled={disabled} accessibilityRole="button" style={s.primary} onPress={() => setOpen(true)}>
        <Text style={s.white}>＋ 新增共享待辦</Text>
      </Pressable>
    );
  return (
    <View style={s.card}>
      <Text style={s.label}>
        {original ? "編輯 · " : "新增至"}
        {label}
      </Text>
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
            const details = { title: title.trim(), date: date.trim(), assignee };
            if (await save(original ? { action: "edit", original, ...details } : { action: "create", ...details })) close();
          }}
        >
          <Text style={s.white}>{original ? "儲存修改" : "確認新增"}</Text>
        </Pressable>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  danger: { color: "#A03930", fontWeight: "600", fontSize: 16 },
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
