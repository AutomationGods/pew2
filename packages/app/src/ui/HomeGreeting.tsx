/**
 * Home before there are any chats: a large Pew, a status line, the greeting on
 * one line and a dim hint. `HomeBoard` takes over once there is something to list.
 * Pew is decorative to assistive tech unless `onPressPew` makes it a button.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Reanimated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { headlineFace, theme } from "../theme";
import { Dissolve } from "./motion/Dissolve";
import { Pew } from "../pew/Pew";
import { homeMood } from "../pew/palette";
import type { PewMood } from "../pew/engine";
import { Led } from "./stage/Led";
import { usePalette } from "./appearance";
import { themedStyles, type Palette } from "../palette";

export interface HomeGreetingProps {
  /** The agent's brand colour; none is pew2's own coral. */
  color?: string;
  busy: boolean;
  /** The machine answered. Asleep otherwise. Defaults to online. */
  online?: boolean;
  /** Something nothing here can fix (a rotated key): Pew looks worried. */
  failed?: boolean;
  /** One line. Omit to draw Pew alone. */
  text?: string;
  /** Under Pew, e.g. "Ready · pew2 · 3 changed". */
  status?: string;
  /** Tapping Pew (the agent carousel). Shows the hint when set. */
  onPressPew?: () => void;
  /**
   * The keyboard's progress, 0 closed to 1 open. While you type the screen is
   * the sentence's: everything but Pew dissolves away, and Pew shrinks and
   * settles into the middle of what is left.
   */
  typing?: SharedValue<number>;
  /** Pew smiles (its tap is about to open the agent switcher, which carries the smile on). */
  smiling?: boolean;
}

/** Pew's size while typing, as a fraction of the hero. */
const TYPING_SCALE = 0.5;

/** Big enough to be the screen's subject, small enough to leave the greeting room. */
const HERO = 200;

export function HomeGreeting({
  color,
  busy,
  online = true,
  failed = false,
  text,
  status,
  onPressPew,
  typing,
  smiling = false,
}: HomeGreetingProps) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const mood: PewMood = smiling ? "happy" : failed ? "oops" : homeMood(online, busy);
  // Height of everything under Pew, so a typing Pew can move down by half of
  // it and sit in the middle of the block once the rest has gone.
  const below = useSharedValue(0);
  const still = useSharedValue(0);
  const k = typing ?? still;
  const pewStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (below.value / 2) * k.value },
      { scale: 1 - (1 - TYPING_SCALE) * k.value },
    ],
  }));
  // Gone well before the keyboard lands, so nothing is caught mid-shrink.
  const restStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - k.value * 2.2),
  }));
  const [hidden, setHidden] = useState(false);
  // Whether the faded text still takes taps, flipped once the keyboard has
  // finished moving (a re-render mid-slide costs the frames the composer needs
  // to track it). In between, the text is already fading out of reach.
  useAnimatedReaction(
    () => (k.value >= 0.99 ? 1 : k.value <= 0.01 ? 0 : -1),
    (now, before) => {
      if (now !== -1 && now !== before) runOnJS(setHidden)(now === 1);
    },
  );
  return (
    <View style={styles.root}>
      <Reanimated.View style={[styles.spot, pewStyle]}>
        <Dissolve>
          <Pew
            // Holds its pose while the keyboard slides, so the composer gets
            // every frame to track it.
            holdWhile={typing}
            size={HERO}
            mood={mood}
            color={color}
            interactive
            onPress={onPressPew}
            accessibilityLabel={onPressPew ? "Switch agent" : undefined}
          />
        </Dissolve>
      </Reanimated.View>
      <Reanimated.View
        style={[styles.rest, restStyle]}
        pointerEvents={hidden ? "none" : "box-none"}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
        onLayout={(e) => {
          below.value = e.nativeEvent.layout.height;
        }}
      >
        {status !== undefined && (
          <Led tone="dim" style={styles.status}>
            {status}
          </Led>
        )}
        {/* The line's space is held whether or not there is a greeting yet, so
          it fades in where it will stay instead of nudging what is under it. */}
        <View style={styles.textHold}>
          {text !== undefined && (
            <Dissolve kind="swap" dissolveKey={text} delay={40} style={styles.textWrap}>
              <Text
                style={styles.text}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.5}
              >
                {text}
              </Text>
            </Dissolve>
          )}
        </View>
        {onPressPew && (
          <Text style={styles.hint} numberOfLines={1}>
            Tap Pew to switch agent
          </Text>
        )}
      </Reanimated.View>
    </View>
  );
}

/** The greeting's line height, held before the greeting arrives. */
const GREETING_LINE = 34;

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    root: { alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
    rest: { alignSelf: "stretch", alignItems: "center" },
    spot: { width: HERO, height: HERO, alignItems: "center", justifyContent: "center" },
    status: { marginTop: theme.space(1) },
    textHold: { alignSelf: "stretch", marginTop: theme.space(2), minHeight: GREETING_LINE },
    textWrap: { alignSelf: "stretch", paddingHorizontal: theme.gutter },
    text: {
      color: p.color.text,
      ...headlineFace(p.scheme),
      fontSize: 26,
      lineHeight: GREETING_LINE,
      textAlign: "center",
    },
    hint: { color: p.color.textDim, fontSize: 13, marginTop: theme.space(1) },
  }),
);
