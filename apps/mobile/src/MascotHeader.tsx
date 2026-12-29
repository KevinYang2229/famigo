import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View, AccessibilityInfo } from "react-native";
import { Avatar } from "./Mascot";
import { displayName, type Profile } from "./mascotProfile";
import type { Motion } from "./owlMotion";

export function MascotHeader({
  profile,
  motion,
  offline,
  onPress,
}: {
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
      <View style={s.line} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={displayName(profile) + "，開啟角色設定"}
        onPress={onPress}
        style={s.button}
      >
        <View style={s.disc}>
          <Animated.View
            style={[
              s.ring,
              offline && { borderColor: "#AF7261" },
              motion === "think" && {
                borderTopColor: "#176B60",
                borderRightColor: "#176B60",
                transform: [{ rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
              },
              motion === "reply" && {
                borderColor: "#176B60",
                opacity: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.3, 1] }),
              },
            ]}
          />
          <View pointerEvents="none" style={{ marginTop: -10 }}>
            <Avatar items={profile.accessories} skin={profile.skin} active motion={motion} />
          </View>
        </View>
        <View style={s.name}>
          <View style={[s.dot, { backgroundColor: offline ? "#B45309" : "#188572" }]} />
          <Text numberOfLines={1} style={s.label}>
            {displayName(profile)}
            {motion === "think" ? " · 思考中" : offline ? " · 離線" : ""}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  header: { alignItems: "center", paddingTop: 13, paddingBottom: 3 },
  line: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 54,
    borderBottomWidth: 1,
    borderColor: "#DAE7E3",
    backgroundColor: "white",
  },
  button: { alignItems: "center", maxWidth: "90%" },
  disc: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#D5EFE8",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#203C36",
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 7,
    shadowOpacity: 0.16,
    elevation: 3,
  },
  ring: { position: "absolute", width: 78, height: 78, borderRadius: 39, borderWidth: 2, borderColor: "#A8D6CA" },
  name: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginTop: 5,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#DAE7E3",
    backgroundColor: "white",
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { color: "#164E44", fontSize: 13, fontWeight: "600", flexShrink: 1 },
});
