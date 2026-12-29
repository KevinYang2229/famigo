import { type Accessory, accessoryIds, accessories } from "./mascotProfile";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Image, View } from "react-native";
import { movement, resting, wingAngles, type Motion } from "./owlMotion";
const body = require("../assets/owl-plush.png"),
  eyes = require("../assets/owl-plush-eyes.png"),
  left = require("../assets/owl-plush-wing-l.png"),
  right = require("../assets/owl-plush-wing-r.png");
const layer = { position: "absolute" as const, width: 72, height: 72, left: 0, top: 0 };
const wardrobe: Record<Accessory, number> = {
  glasses: require("../assets/owl-acc-glasses.png"),
  beret: require("../assets/owl-acc-beret.png"),
  scarf: require("../assets/owl-acc-scarf.png"),
  "santa-hat": require("../assets/owl-acc-santa-hat.png"),
};
// The 128-unit accessory canvas extends 8 units past each side of the 112-unit body.
function Layers({ items }: { items: Accessory[] }) {
  const margin = (72 * 8) / 112;
  return (
    <>
      {accessoryIds
        .filter((id) => items.includes(id))
        .map((id) => (
          <Image
            key={id}
            fadeDuration={0}
            source={wardrobe[id]}
            style={{ position: "absolute", width: 72 + 2 * margin, height: 72 + 2 * margin, top: -margin, left: -margin }}
          />
        ))}
    </>
  );
}
export function Owl({ items, active, motion }: { items: Accessory[]; active: boolean; motion?: Motion }) {
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [reduce, setReduce] = useState(true);
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    if (!active) return;
    let live = true;
    const update = () => setHour(new Date().getHours());
    const time = setInterval(update, 60000);
    const app = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      update();
    });
    const access = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduce(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      clearInterval(time);
      app.remove();
      access.remove();
    };
  }, [active]);
  const mode = motion ?? resting(hour);
  const enabled = active && foreground && !reduce;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={["絨毛貓頭鷹", ...items.map((id) => accessories[id].name)].join("、")}
      style={{ width: 72, height: 72 }}
    >
      {enabled ? (
        <Sequence mode={mode} items={items} />
      ) : (
        <>
          {[body, eyes, left, right].map((source, i) => (
            <Image key={i} source={source} style={layer} />
          ))}
          <Layers items={items} />
        </>
      )}
    </View>
  );
}
function Sequence({ mode, items }: { mode: Motion; items: Accessory[] }) {
  const [v] = useState(() => ({
    y: new Animated.Value(0),
    angle: new Animated.Value(0),
    phase: new Animated.Value(0),
    blink: new Animated.Value(0),
    look: new Animated.Value(0),
  }));
  useEffect(() => {
    const timing = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, {
        toValue,
        duration,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
        isInteraction: false,
      });
    const loop = (steps: Animated.CompositeAnimation[]) =>
      Animated.loop(Animated.sequence(steps), { iterations: -1, resetBeforeIteration: false });
    const blink = loop([
      Animated.delay(mode === "night" ? 1600 : 4350),
      timing(v.blink, 1, 85),
      Animated.delay(mode === "night" ? 3200 : 65),
      timing(v.blink, 0, 110),
    ]);
    const gaze = loop([
      timing(v.look, 1, 850),
      timing(v.look, 0, 650),
      Animated.delay(1850),
      timing(v.look, -1, 750),
      timing(v.look, 0, 800),
    ]);
    blink.start();
    gaze.start();
    return () => {
      blink.stop();
      gaze.stop();
      v.blink.setValue(0);
    };
  }, [mode, v]);
  useEffect(() => {
    const repeat = ["idle", "night", "think"].includes(mode);
    const config = { useNativeDriver: true, isInteraction: false };
    const steps = movement(mode).map(([duration, height, tilt]) =>
      Animated.parallel([
        Animated.timing(v.y, { ...config, toValue: height, duration, easing: Easing.inOut(Easing.sin) }),
        Animated.timing(v.angle, { ...config, toValue: tilt, duration, easing: Easing.inOut(Easing.sin) }),
      ]),
    );
    const duration = { idle: 3400, night: 4900, wave: 1400, cheer: 1100, think: 2900, reply: 1150 }[mode];
    v.phase.setValue(0);
    const bodyMotion = Animated.sequence(steps);
    const phase = Animated.timing(v.phase, { ...config, toValue: 1, duration, easing: Easing.linear });
    const animation = Animated.parallel(
      repeat
        ? [Animated.loop(bodyMotion, { iterations: -1, resetBeforeIteration: false }), Animated.loop(phase)]
        : [bodyMotion, phase],
    );
    animation.start();
    return () => animation.stop();
  }, [mode, v]);
  const angles = wingAngles(mode);
  const turn = (sign: number) =>
    v.phase.interpolate({
      inputRange: angles.map((_, i) => i / (angles.length - 1)),
      outputRange: angles.map((a) => a * sign + "deg"),
    });
  const tuck = (n: number) => v.phase.interpolate({ inputRange: [0, 0.18, 0.82, 1], outputRange: [0, n, n, 0] });
  const rotate = v.angle.interpolate({ inputRange: [-10, 10], outputRange: ["-10deg", "10deg"] });
  const eye = v.blink.interpolate({ inputRange: [0, 1], outputRange: [1, 0.04] });
  return (
    <Animated.View style={[layer, { transform: [{ translateY: v.y }, { rotate }] }]}>
      <Image source={body} style={layer} />
      {[26, 47].map((x) => (
        <View
          key={x}
          style={{
            position: "absolute",
            left: x - 7.5,
            top: 19,
            width: 15,
            height: 16,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <Animated.View style={{ width: 15, height: 16, transform: [{ scaleY: eye }] }}>
            <Animated.Image
              source={eyes}
              style={[
                layer,
                {
                  left: 7.5 - x,
                  top: -19,
                  transform: [{ translateX: v.look }, { translateY: mode === "think" ? -1.4 : 0 }],
                },
              ]}
            />
          </Animated.View>
          <Animated.View
            style={{
              position: "absolute",
              width: 15,
              height: 16,
              borderRadius: 8,
              backgroundColor: "#E8B694",
              transform: [{ scaleY: v.blink }],
              justifyContent: "center",
            }}
          >
            <View style={{ height: 1.5, backgroundColor: "#6D3831" }} />
          </Animated.View>
        </View>
      ))}
      {mode === "reply" && (
        <Animated.View
          style={{
            position: "absolute",
            left: 34,
            top: 35,
            width: 4,
            height: 3,
            borderRadius: 2,
            backgroundColor: "#8E4333",
            transform: [
              {
                scaleY: v.phase.interpolate({
                  inputRange: [0, 0.15, 0.3, 0.5, 0.65, 0.8, 1],
                  outputRange: [0, 1, 0, 1, 0, 1, 0],
                }),
              },
            ],
          }}
        />
      )}
      <Animated.Image
        source={left}
        style={[
          layer,
          {
            transformOrigin: [15, 40, 0],
            transform:
              mode === "think"
                ? [{ translateX: tuck(3) }, { translateY: tuck(7) }, { rotate: turn(1) }]
                : [{ rotate: turn(mode === "wave" ? 0 : -1) }],
          },
        ]}
      />
      <Animated.Image
        source={right}
        style={[
          layer,
          {
            transformOrigin: [54, 40, 0],
            transform:
              mode === "think"
                ? [{ translateX: tuck(-3) }, { translateY: tuck(9) }, { rotate: turn(-1.08) }]
                : [{ rotate: turn(1) }],
          },
        ]}
      />
      <Layers items={items} />
    </Animated.View>
  );
}
