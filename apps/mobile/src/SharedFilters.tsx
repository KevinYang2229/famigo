import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { allTasks, type Filters, type sharedSummary } from "./sharedSummary";
type Summary = ReturnType<typeof sharedSummary>;
export function SharedFilters({
  summary,
  filters,
  onChange,
  disabled,
}: {
  summary: Summary;
  filters: Filters;
  onChange: (f: Filters) => void;
  disabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { total, open, completed, late, percent, visible, owners } = summary;
  const dates = { all: "不限日期", late: "已逾期", today: "今天", future: "明天起", none: "無日期" } as const;
  const selected = [
    filters.status === "all" ? "" : filters.status === "done" ? "已完成" : "未完成",
    filters.due === "all" ? "" : dates[filters.due],
    filters.owner === null ? "" : filters.owner || "未指派",
  ].filter(Boolean);
  function chip(label: string, active: boolean, patch: Partial<Filters>) {
    return (
      <Pressable
        key={JSON.stringify(patch)}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        disabled={disabled}
        onPress={() => onChange({ ...filters, ...patch })}
        style={[s.chip, active && s.active]}
      >
        <Text style={[s.label, active && s.white]}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.title}>已載入 {total} 筆</Text>
        <Text style={s.label}>完成率 {percent}%</Text>
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel="已載入待辦完成率"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={s.track}
      >
        <View style={[s.fill, { width: `${percent}%` }]} />
      </View>
      <View style={s.row}>
        <Text style={s.note}>未完成 {open}</Text>
        <Text style={s.note}>已完成 {completed}</Text>
        <Text style={late ? s.warning : s.note}>已逾期 {late}</Text>
      </View>
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={s.button}
        >
          <Text style={s.label}>
            {expanded ? "收合篩選" : "篩選待辦"} · 顯示 {visible.length} 筆
          </Text>
        </Pressable>
        {!!selected.length && (
          <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onChange(allTasks)} style={s.button}>
            <Text style={s.label}>清除篩選</Text>
          </Pressable>
        )}
      </View>
      {!expanded && !!selected.length && <Text style={s.note}>{selected.join(" · ")}</Text>}
      {expanded && (
        <>
          <Text style={s.title}>完成狀態</Text>
          <View style={s.wrap}>
            {(["all", "open", "done"] as const).map((status) =>
              chip({ all: "全部", open: "未完成", done: "已完成" }[status], filters.status === status, {
                status,
                ...(status === "done" && filters.due === "late" ? { due: "all" as const } : {}),
              }),
            )}
          </View>
          <Text style={s.title}>到期日（台北時間）</Text>
          <View style={s.wrap}>
            {(Object.keys(dates) as Filters["due"][]).map((due) =>
              chip(dates[due], filters.due === due, { due, ...(due === "late" ? { status: "open" as const } : {}) }),
            )}
          </View>
          <Text style={s.title}>負責人</Text>
          <View style={s.wrap}>
            {chip("所有人", filters.owner === null, { owner: null })}
            {[...owners].map(([owner, n]) => chip((owner || "未指派") + " · " + n, owner === filters.owner, { owner }))}
          </View>
        </>
      )}
      {!visible.length && <Text style={s.note}>沒有符合條件的待辦，請調整或清除篩選。</Text>}
    </View>
  );
}
const s = StyleSheet.create({
  card: { padding: 14, gap: 10, borderRadius: 16, backgroundColor: "#F0F6F4" },
  row: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", alignItems: "center", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  title: { fontSize: 15, fontWeight: "600", color: "#172B29" },
  note: { fontSize: 14, color: "#4A5C59", lineHeight: 21 },
  warning: { color: "#A03930", fontWeight: "600" },
  label: { color: "#126554", fontWeight: "600", fontSize: 15 },
  button: { paddingVertical: 10 },
  chip: { backgroundColor: "white", borderRadius: 18, paddingHorizontal: 12, paddingVertical: 11, maxWidth: "100%" },
  active: { backgroundColor: "#126554" },
  white: { color: "white" },
  track: { height: 9, backgroundColor: "#D9E8E2", borderRadius: 9, overflow: "hidden" },
  fill: { height: 9, borderRadius: 9, backgroundColor: "#168269" },
});
