/**
 * A short label: kickers, status words, receipts and counters. The colour
 * carries the state (the accent unless a tone says otherwise); `unlit` drops
 * it to a regular weight. One line, always.
 */
import { memo } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { theme } from "../../theme";
import type { Palette } from "../../palette";
import { usePalette } from "../appearance";
import { useAgentColor } from "./agentColor";

export type LedTone = "agent" | "dim" | "attention" | "plus" | "minus" | "danger" | "text";

export interface LedProps {
  children: React.ReactNode;
  tone?: LedTone;
  /** Overrides the tone's colour (a worker's role colour, a provider's brand). */
  color?: string;
  size?: number;
  /** Unlit: regular weight. Dim tone is always unlit. */
  unlit?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

function toneInk(tone: Exclude<LedTone, "agent">, c: Palette["color"]): string {
  return {
    dim: c.textDim,
    attention: c.attention,
    plus: c.success,
    minus: c.danger,
    danger: c.danger,
    text: c.text,
  }[tone];
}

function LedView({
  children,
  tone = "agent",
  color,
  size = theme.stage.ledSize,
  unlit = false,
  style,
  numberOfLines = 1,
}: LedProps) {
  const agent = useAgentColor();
  const palette = usePalette();
  const ink = color ?? (tone === "agent" ? agent : toneInk(tone, palette.color));
  const lit = !unlit && tone !== "dim";
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: size,
          lineHeight: Math.round(size * 1.35),
          letterSpacing: theme.stage.ledSpacing,
          fontWeight: lit ? "600" : "500",
          color: ink,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export const Led = memo(LedView);
