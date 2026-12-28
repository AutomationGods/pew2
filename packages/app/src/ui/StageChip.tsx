/** A small control: a quiet fill at rest, tinted with its state colour when lit.
 * One shape for the context row above the composer and the selectors in it.
 */
import { memo, type ReactNode } from "react";
import { StyleSheet, View, type AccessibilityRole, type AccessibilityState } from "react-native";
import { theme } from "../theme";
import { withAlpha } from "../motion";
import { Led, type LedTone } from "./stage/Led";
import { PressScale } from "./stage/PressScale";
import { useAgentColor } from "./stage/agentColor";
import type { haptics } from "./haptics";
import { usePalette } from "./appearance";
import { themedStyles, type Palette } from "../palette";

/** Matches the composer's send/mic pill so a row of chips and buttons aligns. */
export const STAGE_CHIP_HEIGHT = 32;

export interface StageChipProps {
  label: string;
  /** Solid outline in the agent colour (or `attention` amber) and a coloured label. */
  lit?: boolean;
  /** Tighter padding, for a short value (a number) in a crowded row. */
  compact?: boolean;
  tone?: Extract<LedTone, "agent" | "attention" | "dim" | "danger" | "text">;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  feel?: keyof typeof haptics | "none";
  accessibilityLabel: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  accessibilityHint?: string;
  maxLabelWidth?: number;
}

function StageChipView({
  label,
  lit = false,
  compact = false,
  tone,
  leading,
  trailing,
  onPress,
  feel = "tap",
  maxLabelWidth,
  ...a11y
}: StageChipProps) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const agent = useAgentColor();
  const ink =
    tone === "attention"
      ? palette.color.attention
      : tone === "danger"
        ? palette.color.danger
        : agent;
  const ledTone = tone ?? (lit ? "agent" : "dim");
  const body = (
    <>
      {leading}
      <Led tone={ledTone} unlit={!lit} style={{ maxWidth: maxLabelWidth, flexShrink: 1 }}>
        {label}
      </Led>
      {trailing}
    </>
  );
  const style = [
    styles.chip,
    compact && styles.compact,
    lit && { backgroundColor: withAlpha(ink, 0.14) },
  ];
  if (!onPress)
    return (
      <View
        style={style}
        accessible
        accessibilityRole="text"
        accessibilityLabel={a11y.accessibilityLabel}
      >
        {body}
      </View>
    );
  return (
    <PressScale style={style} feel={feel} onPress={onPress} {...a11y}>
      {body}
    </PressScale>
  );
}
export const StageChip = memo(StageChipView);

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    compact: { paddingHorizontal: theme.space(2), gap: theme.space(1) },
    chip: {
      backgroundColor: p.composer.chip,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(1.5),
      height: STAGE_CHIP_HEIGHT,
      borderRadius: theme.radius.pill,
      paddingHorizontal: theme.space(3),
      flexShrink: 1,
    },
  }),
);
