import { useState } from "react";
import * as SecureStore from "expo-secure-store";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import { memberIcons } from "./memberIcons";
import { colors as C } from "./theme";

export function MemberAvatar({ name, icon }: { name: string; icon?: string }) {
  const initial = Array.from(name.trim())[0] || "家";
  const palette = [C.peach, C.sage, C.apricot];
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette[(initial.codePointAt(0) ?? 0) % palette.length],
      }}
    >
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 16, fontWeight: "700", color: C.ink }}>
        {icon || initial}
      </Text>
    </View>
  );
}

const iconKey = (uid: string, id: string) => "famigo.icon." + uid + "." + id;
export function readIcon(uid: string, id: string) {
  try {
    const icon = SecureStore.getItem(iconKey(uid, id));
    return memberIcons.find((i) => i === icon) ?? "";
  } catch {
    return "";
  }
}
export function AvatarPicker({ uid, id, name }: { uid: string; id: string; name: string }) {
  const [icon, setIcon] = useState(() => readIcon(uid, id));
  const [open, setOpen] = useState(false);
  function choose(next: (typeof memberIcons)[number]) {
    try {
      SecureStore.setItem(iconKey(uid, id), next || "initial");
      setIcon(next);
      setOpen(false);
    } catch {
      Alert.alert("無法儲存頭像，請再試一次。");
    }
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"設定 " + name + " 的頭像"}
        style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}
        onPress={() => setOpen(true)}
      >
        <MemberAvatar name={name} icon={icon} />
      </Pressable>
      {open && (
        <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <View style={{ flex: 1, backgroundColor: "#402F2966", justifyContent: "center", padding: 24 }}>
            <View style={{ padding: 20, borderRadius: 24, backgroundColor: C.surface, gap: 14 }}>
              <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 18, color: C.ink }}>
                為 {name} 選頭像
              </Text>
              <Text style={{ color: C.soft }}>只有你在這支手機上看得到。</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                {memberIcons.map((i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel={i || "使用暱稱首字"}
                    accessibilityState={{ selected: icon === i }}
                    onPress={() => choose(i)}
                    style={{
                      width: "29%",
                      minHeight: 56,
                      borderRadius: 16,
                      backgroundColor: icon === i ? C.peach : C.bg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <MemberAvatar name={name} icon={i} />
                  </Pressable>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                style={{ minHeight: 44, justifyContent: "center", alignItems: "center" }}
                onPress={() => setOpen(false)}
              >
                <Text style={{ color: C.brand, fontSize: 16 }}>取消</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}
