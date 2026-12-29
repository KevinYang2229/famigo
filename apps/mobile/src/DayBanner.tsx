import { colors as C } from "./theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import { View, Text, StyleSheet, useWindowDimensions } from "react-native";
import { Avatar } from "./Mascot";
import type { Profile } from "./mascotProfile";
import type { Motion } from "./owlMotion";

export function DayBanner({
  profile,
  caption,
  title,
  detail,
  motion,
}: {
  profile: Profile;
  caption: string;
  title: string;
  detail: string;
  motion?: Motion;
}) {
  const { width } = useWindowDimensions();
  const narrow = width < 390;
  return (
    <View style={[s.scene, narrow && s.smallScene]}>
      <View style={s.sun} />
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{position:"absolute",right:narrow ? 55 : 87,top:22,transform:[{rotate:"-14deg"}]}}>
        <Ionicons name="heart" size={17} color="#D97457" />
      </View>
      <View style={s.hill} />
      <View style={s.foreground} />
      <View style={[s.friend, narrow && s.smallFriend]} pointerEvents="none">
        <View style={s.shadow} />
        <Avatar skin={profile.skin} items={profile.accessories} active motion={motion} />
      </View>
      <Text style={s.caption}>{caption}</Text>
      <Text style={[s.title, narrow && s.smallTitle]}>{title}</Text>
      <Text style={s.detail}>{detail}</Text>
    </View>
  );
}
const s = StyleSheet.create({
  scene: {
    overflow: "hidden",
    backgroundColor: C.apricot,
    borderRadius: 26,
    padding: 20,
    paddingRight: 112,
    minHeight: 158,
    paddingTop: 24,
    gap: 8,
  },
  smallScene: { paddingLeft: 16, paddingRight: 84 },
  smallFriend: { right: 7, transform: [{ scale: 0.98 }] },
  smallTitle: { fontSize: 20 },
  sun: { position: "absolute", width: 52, height: 52, borderRadius: 26, backgroundColor: "#FFBC60", right: 15, top: 15 },
  hill: {
    position: "absolute",
    width: 250,
    height: 144,
    borderRadius: 125,
    backgroundColor: "#D5DFAE",
    right: -90,
    bottom: -69,
    transform: [{ rotate: "-19deg" }],
  },
  foreground: {
    position: "absolute",
    width: 300,
    height: 122,
    borderRadius: 150,
    backgroundColor: "#A9C49C",
    right: -75,
    bottom: -91,
    transform: [{ rotate: "-5deg" }],
  },
  friend: { position: "absolute", right: 25, bottom: 29, transform: [{ scale: 1.29 }] },
  shadow: {
    position: "absolute",
    bottom: -3,
    width: 62,
    left: 5,
    height: 9,
    borderRadius: 30,
    backgroundColor: "#64533233",
  },
  caption: { color: C.brand, fontSize: 14, fontWeight: "600" },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "800", color: C.ink },
  detail: { fontSize: 14, lineHeight: 21, color: C.soft },
});
