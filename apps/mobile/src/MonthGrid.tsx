import { colors as C, cardSurface } from "./theme";
import { useEffect, useState } from "react";
import { AppState, Pressable, Text, View, StyleSheet } from "react-native";
import { taipeiToday } from "@famigo/contracts/src/poc-client";
import { formatDate } from "@famigo/core/src/review";
import { monthWeeks, shiftMonth } from "./calendar";

export function useToday() {
  const [today, setToday] = useState(() => taipeiToday());
  useEffect(() => {
    const refresh = () => setToday(taipeiToday());
    const timer = setInterval(refresh, 60000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return today;
}

type Props = {
  day: string;
  today: string;
  dates: ReadonlyMap<string, readonly { done: boolean }[]>;
  select: (day: string) => void;
  disabled?: boolean;
};
export function MonthGrid({ day, today, dates, select, disabled }: Props) {
  const rows = dates.get(day) ?? [];
  function nav(label: string, target: string) {
    return (
      <Pressable accessibilityRole="button" disabled={disabled} onPress={() => select(target)} style={s.nav}>
        <Text style={s.link}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <View style={s.grid}>
      <View style={s.row}>
        {nav("上月", shiftMonth(day, -1))}
        <Text accessibilityRole="header" style={s.month}>
          {day.slice(0, 4)} 年 {Number(day.slice(5, 7))} 月
        </Text>
        {nav("下月", shiftMonth(day, 1))}
      </View>
      <View style={s.row}>
        {[..."日一二三四五六"].map((label) => (
          <Text key={label} style={s.week}>
            {label}
          </Text>
        ))}
      </View>
      {monthWeeks(day).map((week, i) => (
        <View style={s.row} key={i}>
          {week.map((date, col) => {
            if (!date) return <View key={col} style={s.day} />;
            const items = dates.get(date) ?? [];
            const open = items.filter((t) => !t.done).length;
            const selected = day === date;
            return (
              <Pressable
                key={date}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={`${date === today ? "今天，" : ""}${formatDate(date)}，未完成 ${open} 件，完成 ${items.length - open} 件`}
                accessibilityState={{ selected, disabled }}
                onPress={() => select(date)}
                style={s.day}
              >
                {(selected || date === today) && (
                  <View pointerEvents="none" style={[s.highlight, selected ? s.selected : s.today]} />
                )}
                <Text style={[s.number, selected && s.white]}>{Number(date.slice(-2))}</Text>
                <Text style={[s.count, open > 0 && date < today && s.late, selected && s.white]}>
                  {open || (items.length ? "✓" : "")}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={s.row}>
        <Text style={s.note}>數字為未完成件數 · ✓ 全部完成</Text>
        {nav("今天", today)}
      </View>
      <Text accessibilityLiveRegion="polite" style={s.month}>
        {formatDate(day, today)} · {rows.length ? `共 ${rows.length} 件` : "沒有安排"}
      </Text>
    </View>
  );
}
const s = StyleSheet.create({
  grid: { ...cardSurface, padding: 10, gap: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  month: { color: C.ink, fontSize: 17, fontWeight: "700", padding: 4, flexShrink: 1 },
  nav: { minHeight: 44, paddingHorizontal: 8, justifyContent: "center" },
  link: { color: C.brand, fontSize: 15, fontWeight: "600" },
  week: { flex: 1, textAlign: "center", color: C.soft, paddingVertical: 6 },
  day: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  highlight: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 2,
    right: 2,
    borderRadius: 12,
  },
  today: { borderWidth: 1, borderColor: C.brand, backgroundColor: C.peach },
  selected: { backgroundColor: C.brand },
  number: { color: C.ink, fontSize: 16, fontWeight: "600" },
  count: { color: C.brand, fontSize: 12, minHeight: 16, fontWeight: "700" },
  late: { color: C.danger },
  white: { color: "white" },
  note: { color: C.soft, fontSize: 13, flexShrink: 1 },
});
