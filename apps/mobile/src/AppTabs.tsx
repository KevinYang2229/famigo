import { SafeAreaView } from "react-native-safe-area-context";
import { colors as C } from "./theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Keyboard, View, Text, Pressable, StyleSheet } from "react-native";
export const tabs = { home: "首頁", tasks: "待辦", chat: "AI 助理", family: "家庭", account: "我的" } as const;
export type Tab = keyof typeof tabs;

const icons = {
  home: ["home-outline", "home"],
  tasks: ["checkbox-outline", "checkbox"],
  chat: ["sparkles-outline", "sparkles"],
  family: ["heart-outline", "heart"],
  account: ["person-outline", "person"],
} as const;
export function AppTabs({ active, select }: { active: Tab; select: (tab: Tab) => void }) {
  return (
    <SafeAreaView edges={{ bottom: "maximum" }} style={s.bar} accessibilityRole="tablist">
      {(Object.keys(tabs) as Tab[]).map((tab) => {
        const selected = active === tab;
        const color = selected ? C.brand : C.soft;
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
              <Ionicons name={icons[tab][selected ? 1 : 0]} size={23} color={color} />
            </View>
            <Text style={{ color, fontSize: 12, fontWeight: selected ? "700" : "500", textAlign: "center" }}>
              {tabs[tab]}
            </Text>
          </Pressable>
        );
      })}
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: C.surface, borderTopWidth: 1, borderColor: C.line, paddingVertical: 7 },
  tab: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 3 },
  icon: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  pill: { paddingHorizontal: 13, paddingVertical: 3, borderRadius: 18 },
  selected: { backgroundColor: C.peach },
});
