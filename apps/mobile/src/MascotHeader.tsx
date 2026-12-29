import { colors as C } from "./theme";
import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View, AccessibilityInfo } from "react-native";
import { Avatar } from "./Mascot";
import { displayName, type Profile } from "./mascotProfile";
import type { Motion } from "./owlMotion";

export function MascotHeader({
  compact,
  streaming,
  profile,
  motion,
  offline,
  onPress,
}: {
  compact: boolean;
  streaming?: boolean;
  profile: Profile;
  motion?: Motion;
  offline: boolean;
  onPress: () => void;
}) {
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (motion !== "think" && motion !== "reply") return;
    let live = true;
    const ring = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: motion === "think" ? 1500 : 900,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    const update = (reduce: boolean) => {
      if (!live) return;
      if (reduce) ring.stop();
      else ring.start();
    };
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", update);
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(update)
      .catch(() => undefined);
    return () => {
      live = false;
      sub.remove();
      ring.stop();
      phase.setValue(0);
    };
  }, [motion, phase]);
  return (
    <View style={s.header}>
      <Text style={s.brand} numberOfLines={1} adjustsFontSizeToFit>
        Famigo<Text style={{ color: "#DB8052" }}>.</Text>
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={displayName(profile) + "，開啟角色設定"}
        onPress={onPress}
        style={s.button}
      >
        {!compact && (
          <View style={s.slot}>
            <View style={s.disc}>
              <Animated.View
                style={[
                  s.ring,
                  offline && { borderColor: "#AF7261" },
                  motion === "think" && {
                    borderTopColor: C.brand,
                    borderRightColor: C.brand,
                    transform: [{ rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
                  },
                  motion === "reply" && {
                    borderColor: C.brand,
                    opacity: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.3, 1] }),
                  },
                ]}
              />
              <View pointerEvents="none" style={{ marginTop: -10 }}>
                <Avatar items={profile.accessories} skin={profile.skin} active motion={motion} />
              </View>
            </View>
          </View>
        )}
        <View style={s.name}>
          <View style={[s.dot, { backgroundColor: offline ? C.warn : C.leaf }]} />
          <Text numberOfLines={1} style={s.label}>
            {displayName(profile)}
            {streaming ? " · 回覆中" : motion === "think" ? " · 思考中" : offline ? " · 離線" : ""}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  brand: { flexShrink: 0, color: C.brand, fontSize: 28, fontWeight: "900", letterSpacing: -1.1 },
  button: { flexDirection: "row-reverse", alignItems: "center", flexShrink: 1, gap: 8, minHeight: 48 },
  slot: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  name: { flexDirection: "row", gap: 6, alignItems: "center", flexShrink: 1 },
  disc: {
    transform: [{ scale: 0.54 }],
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: C.peach,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#203C36",
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 7,
    shadowOpacity: 0.16,
    elevation: 3,
  },
  ring: { position: "absolute", width: 78, height: 78, borderRadius: 39, borderWidth: 2, borderColor: C.peach },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { color: C.soft, fontSize: 13, fontWeight: "600", flexShrink: 1 },
});
