import { Keyboard, View, Text, Pressable, StyleSheet } from "react-native";
export const tabs = { home: "首頁", tasks: "待辦", family: "家庭", chat: "AI 助理", account: "我的" } as const;
export type Tab = keyof typeof tabs;

function TabIcon({ tab, color }: { tab: Tab; color: string }) {
  const stroke = { borderColor: color, borderWidth: 2 };
  const dot = { backgroundColor: color, width: 3, height: 3, borderRadius: 2 };
  const head = { ...stroke, width: 9, height: 9, borderRadius: 5 };
  return (
    <View style={s.icon} accessible={false}>
      {tab === "home" && (
        <>
          <View
            style={[
              stroke,
              {
                position: "absolute",
                top: 4,
                width: 15,
                height: 15,
                borderBottomWidth: 0,
                borderRightWidth: 0,
                transform: [{ rotate: "45deg" }],
              },
            ]}
          />
          <View
            style={[
              stroke,
              {
                width: 17,
                height: 12,
                borderTopWidth: 0,
                marginTop: 8,
                borderBottomLeftRadius: 3,
                borderBottomRightRadius: 3,
              },
            ]}
          />
          <View style={{ position: "absolute", bottom: 2, width: 4, height: 7, backgroundColor: color }} />
        </>
      )}
      {tab === "tasks" && (
        <View style={[stroke, { width: 19, height: 20, borderRadius: 5, alignItems: "center", justifyContent: "center" }]}>
          <View
            style={[
              stroke,
              {
                width: 10,
                height: 6,
                marginBottom: 3,
                borderTopWidth: 0,
                borderRightWidth: 0,
                transform: [{ rotate: "-45deg" }],
              },
            ]}
          />
        </View>
      )}
      {tab === "family" && (
        <>
          {[-5, 5].map((x) => (
            <View key={x} style={{ position: "absolute", alignItems: "center", gap: 2, transform: [{ translateX: x }] }}>
              <View style={head} />
              <View
                style={[
                  stroke,
                  { width: 12, height: 8, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomWidth: 0 },
                ]}
              />
            </View>
          ))}
        </>
      )}
      {tab === "chat" && (
        <>
          <View
            style={[
              stroke,
              {
                width: 22,
                height: 17,
                borderRadius: 7,
                flexDirection: "row",
                gap: 2,
                alignItems: "center",
                justifyContent: "center",
              },
            ]}
          >
            <View style={dot} />
            <View style={dot} />
            <View style={dot} />
          </View>
          <View
            style={{
              position: "absolute",
              bottom: 1,
              left: 5,
              width: 2,
              height: 5,
              backgroundColor: color,
              transform: [{ rotate: "30deg" }],
            }}
          />
        </>
      )}
      {tab === "account" && (
        <>
          <View style={head} />
          <View
            style={[stroke, { width: 18, height: 9, borderTopLeftRadius: 10, borderTopRightRadius: 10, marginTop: 2 }]}
          />
        </>
      )}
    </View>
  );
}
export function AppTabs({ active, select }: { active: Tab; select: (tab: Tab) => void }) {
  return (
    <View style={s.bar} accessibilityRole="tablist">
      {(Object.keys(tabs) as Tab[]).map((tab) => {
        const selected = active === tab;
        const color = selected ? "#136657" : "#586965";
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={tabs[tab]}
            accessibilityState={{ selected }}
            style={s.tab}
            onPress={() => {
              Keyboard.dismiss();
              select(tab);
            }}
          >
            <View style={[s.pill, selected && s.selected]}>
              <TabIcon tab={tab} color={color} />
            </View>
            <Text style={{ color, fontSize: 12, fontWeight: selected ? "700" : "500", textAlign: "center" }}>
              {tabs[tab]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const s = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: "white", borderTopWidth: 1, borderColor: "#DDE7E3", paddingVertical: 5 },
  tab: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 3 },
  icon: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  pill: { paddingHorizontal: 13, paddingVertical: 3, borderRadius: 18 },
  selected: { backgroundColor: "#D8F1E8" },
});
