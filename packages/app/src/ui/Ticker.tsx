/**
 * The chat's status line: one quiet, centred line under the title naming what
 * the agent is doing. Tool calls never enter the thread; this is where they
 * live. Tap it to drop down this turn's steps. Words are decided in
 * `tickerText.ts`.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { theme } from "../theme";
import { Led } from "./stage/Led";
import { Pixel } from "./stage/Pixel";
import { haptics } from "./haptics";
import { ProgressRing } from "./ProgressRing";
import { useReducedMotion } from "./useReducedMotion";
import {
  receiptLength,
  receiptParts,
  receiptText,
  revealParts,
  tickerLine,
  tickerSteps,
  type TickerInput,
} from "./tickerText";
import type { TurnReceipt } from "../activity";
import { useStatusRowHeight } from "./useStatusRowHeight";
import { SPRING } from "../motion";
import { usePalette } from "./appearance";
import { themedStyles, type Palette } from "../palette";

const LINE = 28;

function TickerView(input: TickerInput) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const reduced = useReducedMotion();
  const line = tickerLine(input);
  const steps = useMemo(() => tickerSteps(input.activity), [input.activity]);
  const [open, setOpen] = useState(false);
  const [listHeight, setListHeight] = useState(0);
  const height = useSharedValue(0);
  const turn = useSharedValue(0);
  useEffect(() => {
    const to = open ? listHeight : 0;
    height.value = reduced ? to : withSpring(to, SPRING.settle);
    turn.value = reduced ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: 180 });
  }, [open, listHeight, reduced, height, turn]);
  const drop = useAnimatedStyle(() => ({ height: height.value }));
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));
  const attention = line.tone === "attention";

  return (
    // Fades in when it mounts (a chat that has just finished reopening), so
    // the line arrives with the messages rather than snapping in.
    <Animated.View entering={reduced ? undefined : FadeIn.duration(260)}>
      <Pressable
        onPress={() => {
          haptics.select();
          setOpen((o) => !o);
        }}
        hitSlop={{ bottom: 12 }}
        accessibilityRole="button"
        accessibilityLabel={line.text}
        accessibilityState={{ expanded: open }}
        accessibilityHint="Shows this turn's steps"
        style={styles.line}
      >
        {attention ? (
          <View style={styles.dot} />
        ) : input.working && !input.offline ? (
          <ProgressRing size={13} />
        ) : null}
        <Led tone={attention ? "attention" : "dim"} style={styles.text}>
          {line.text}
        </Led>
        <Animated.View style={chevron}>
          <Ionicons name="chevron-down" size={13} color={palette.color.textDim} />
        </Animated.View>
      </Pressable>
      {/* Hangs over the thread rather than sitting in the measured top area:
          growing that area moved the whole chat down every time the list
          opened. Absolute, so the line's own height never changes. */}
      <Animated.View style={[styles.drop, drop]} pointerEvents={open ? "auto" : "none"}>
        <View
          style={styles.list}
          onLayout={(e: LayoutChangeEvent) => setListHeight(e.nativeEvent.layout.height)}
        >
          {steps.length === 0 ? (
            <Led tone="dim">No steps this turn</Led>
          ) : (
            steps.map((step) => (
              <View key={step.id} style={styles.step}>
                <View style={styles.stepMark}>
                  {step.state === "live" ? (
                    <Pixel kind="live" />
                  ) : (
                    <Ionicons
                      name={step.state === "failed" ? "close" : "checkmark"}
                      size={14}
                      color={step.state === "failed" ? palette.color.danger : palette.color.textDim}
                    />
                  )}
                </View>
                <Led tone="text">{step.verb}</Led>
                <View style={styles.stepTarget}>
                  <Led tone="dim">{step.target}</Led>
                </View>
              </View>
            ))
          )}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export const Ticker = memo(TickerView);

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    // Pulled up under the title, inside the bar's own padding, and no wider than
    // the space between the bar's buttons, so it never covers one.
    line: {
      alignSelf: "center",
      maxWidth: "62%",
      height: LINE,
      marginTop: -theme.space(4),
      marginBottom: theme.space(1),
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(1.5),
    },
    text: { flexShrink: 1 },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: p.color.attention },
    drop: {
      position: "absolute",
      top: LINE - theme.space(2),
      left: theme.gutter,
      right: theme.gutter,
      zIndex: 10,
      overflow: "hidden",
      backgroundColor: p.color.surfaceRaised,
      borderRadius: theme.radius.lg,
    },
    list: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      gap: theme.space(2.5),
      padding: theme.space(4),
    },
    step: { flexDirection: "row", alignItems: "center", gap: theme.space(2) },
    stepMark: { width: 16, alignItems: "center" },
    stepTarget: { flex: 1 },
    // On the thread's rail like the replies above it: the list's footer spans
    // the full width, so the row carries the gutter itself.
    receipt: {
      marginTop: theme.space(5),
      paddingHorizontal: theme.gutter,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(2),
      overflow: "hidden",
    },
  }),
);

/** Per character of the receipt's type-on. */
const TYPE_MS = 28;

/** The finished turn under the thread, typed on left to right the first time. */
function LedReceiptView({ receipt }: { receipt: TurnReceipt }) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const reduced = useReducedMotion();
  const height = useStatusRowHeight();
  const parts = useMemo(() => receiptParts(receipt), [receipt]);
  const total = receiptLength(parts);
  const [shown, setShown] = useState(reduced ? total : 0);
  useEffect(() => {
    if (reduced) {
      setShown(total);
      return;
    }
    setShown(0);
    const timer = setInterval(() => {
      setShown((n) => {
        if (n + 1 >= total) clearInterval(timer);
        return Math.min(total, n + 1);
      });
    }, TYPE_MS);
    return () => clearInterval(timer);
  }, [parts, total, reduced]);
  return (
    <View style={[styles.receipt, { height }]} accessible accessibilityLabel={receiptText(receipt)}>
      {revealParts(parts, shown).map((part, i) => (
        <Led key={i} tone={part.tone}>
          {part.text}
        </Led>
      ))}
    </View>
  );
}

export const LedReceipt = memo(LedReceiptView);
