/**
 * The app's button, a flat rounded rectangle in one of three weights.
 *
 *   primary    filled with the accent. One per screen: the thing you came to do.
 *   secondary  a quiet fill with a plain label.
 *   danger     secondary in the danger tone, for leaving or deleting.
 *
 * Pressing sinks it and plays the caller's haptic; Reduce Motion drops the
 * sink. The label is one line in sentence case, so keep it short.
 */
import { memo, useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { theme } from "../../theme";
import { usePalette } from "../appearance";
import { SPRING } from "../../motion";
import { haptics } from "../haptics";
import { useReducedMotion } from "../useReducedMotion";
import { useAgentColor } from "./agentColor";
import { inkOn, themedStyles, type Palette } from "../../palette";

export type StageButtonKind = "primary" | "secondary" | "danger";

export interface StageButtonProps {
  label: string;
  onPress: () => void;
  kind?: StageButtonKind;
  /** Overrides the agent colour (GG Goals' Ken purple, a pairing's green). */
  color?: string;
  disabled?: boolean;
  /** Haptic on press; `none` when the screen it opens makes its own. */
  feel?: keyof typeof haptics | "none";
  /** Something before the label: a DotGlyph, a spinner. */
  icon?: ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  /** Shorter, for a row of two or three. */
  compact?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SINK = SPRING.press;
const HEIGHT = 50;
const COMPACT = 42;

function StageButtonView({
  label,
  onPress,
  kind = "primary",
  color,
  disabled = false,
  feel,
  icon,
  accessibilityLabel,
  accessibilityHint,
  style,
  compact = false,
}: StageButtonProps) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const agent = useAgentColor();
  const reduce = useReducedMotion();
  const ink = kind === "danger" ? palette.color.danger : (color ?? agent);
  const lit = kind === "primary" && !disabled;

  const scale = useSharedValue(1);
  const pressed = useSharedValue(0);

  // The ink blends on the UI thread when it changes (the agent carousel's
  // arrows), from whatever is showing, so the button recolours in place.
  const from = useSharedValue(ink);
  const to = useSharedValue(ink);
  const blend = useSharedValue(1);
  useEffect(() => {
    if (ink === to.value) return;
    from.value = interpolateColor(blend.value, [0, 1], [from.value, to.value]) as string;
    to.value = ink;
    blend.value = 0;
    blend.value = reduce ? 1 : withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) });
  }, [ink, reduce, from, to, blend]);
  const live = useAnimatedStyle(() => {
    const c = interpolateColor(blend.value, [0, 1], [from.value, to.value]) as string;
    return { backgroundColor: c };
  });

  const body = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const wash = useAnimatedStyle(() => ({ opacity: pressed.value * 0.12 }));

  const height = compact ? COMPACT : HEIGHT;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={() => {
        pressed.value = withTiming(1, { duration: 90 });
        if (!reduce) scale.value = withSpring(0.97, SINK);
      }}
      onPressOut={() => {
        pressed.value = withTiming(0, { duration: 220 });
        scale.value = withSpring(1, SINK);
      }}
      onPress={() => {
        const f = feel ?? (kind === "danger" ? "warned" : "tap");
        if (f !== "none") haptics[f]();
        onPress();
      }}
      style={[
        styles.base,
        { minHeight: height },
        lit && live,
        disabled && styles.disabled,
        body,
        style,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.wash, wash]} pointerEvents="none" />
      <View style={styles.row}>
        {icon}
        <Animated.Text
          numberOfLines={1}
          style={[
            styles.label,
            {
              color: lit
                ? inkOn(ink)
                : kind === "danger"
                  ? ink
                  : disabled
                    ? palette.color.textDim
                    : palette.color.text,
            },
          ]}
        >
          {label}
        </Animated.Text>
      </View>
    </AnimatedPressable>
  );
}

export const StageButton = memo(StageButtonView);

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    base: {
      alignSelf: "stretch",
      borderRadius: 13,
      backgroundColor: p.color.surfacePressed,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: theme.space(4),
      paddingVertical: theme.space(2),
    },
    wash: { borderRadius: 13, backgroundColor: p.color.text },
    disabled: { opacity: 0.55 },
    row: { flexDirection: "row", alignItems: "center", gap: theme.space(2), maxWidth: "100%" },
    label: { fontSize: 16, lineHeight: 21, fontWeight: "600", flexShrink: 1 },
  }),
);
