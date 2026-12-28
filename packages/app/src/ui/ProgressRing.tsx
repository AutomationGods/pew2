/**
 * A small status ring: filled to a plan's progress when the agent reported
 * one, otherwise a short arc that turns. Decorative; the row says it in words.
 */
import { memo, useEffect, useMemo } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { usePalette } from "./appearance";
import { useAppActive } from "./useAppActive";
import { useReducedMotion } from "./useReducedMotion";

const STROKE = 2.5;

function arc(size: number, from: number, sweep: number) {
  const path = Skia.Path.Make();
  path.addArc(Skia.XYWHRect(STROKE / 2, STROKE / 2, size - STROKE, size - STROKE), from, sweep);
  return path;
}

function ProgressRingView({ fraction, size = 18 }: { fraction?: number; size?: number }) {
  const palette = usePalette();
  const reduced = useReducedMotion();
  const active = useAppActive();
  const still = reduced || !active || fraction !== undefined;
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = 0;
    if (still) return;
    turn.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [still, turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const track = useMemo(() => arc(size, 0, 360), [size]);
  const filled = useMemo(
    () =>
      arc(size, -90, fraction === undefined ? 100 : Math.max(0.06, Math.min(1, fraction)) * 360),
    [fraction, size],
  );
  const box = { width: size, height: size };
  return (
    <View
      style={box}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={spin}>
        <Canvas style={box}>
          <Path path={track} style="stroke" strokeWidth={STROKE} color={palette.color.border} />
          <Path
            path={filled}
            style="stroke"
            strokeWidth={STROKE}
            strokeCap="round"
            color={palette.color.accent}
          />
        </Canvas>
      </Animated.View>
    </View>
  );
}

export const ProgressRing = memo(ProgressRingView);
