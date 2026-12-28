/**
 * The app's divider: a quiet solid line, or dots where a wire is being drawn.
 *
 * React Native draws `borderStyle: "dotted"` only when all four sides carry it,
 * so this clips a box to its top edge.
 */
import { memo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { usePalette } from "../appearance";

interface DashedRuleProps {
  color?: string;
  /** A column divider rather than a row divider. */
  vertical?: boolean;
  /** Dots instead of dashes, and how thick (a wire is 2). */
  dotted?: boolean;
  weight?: number;
  style?: StyleProp<ViewStyle>;
}

function DashedRuleView({
  color: colorProp,
  vertical = false,
  dotted = false,
  weight = 1,
  style,
}: DashedRuleProps) {
  const palette = usePalette();
  const color = colorProp ?? palette.stage.dash;
  return (
    <View
      style={[
        vertical
          ? { width: weight, alignSelf: "stretch", overflow: "hidden" }
          : { height: weight, alignSelf: "stretch", overflow: "hidden" },
        style,
      ]}
      pointerEvents="none"
    >
      <View
        style={[
          vertical ? { width: weight * 4, flex: 1 } : { height: weight * 4 },
          {
            borderWidth: weight,
            borderStyle: dotted ? "dotted" : "solid",
            borderRadius: 1,
            borderColor: color,
          },
        ]}
      />
    </View>
  );
}

export const DashedRule = memo(DashedRuleView);
