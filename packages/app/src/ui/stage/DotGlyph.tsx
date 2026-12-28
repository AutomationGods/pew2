/**
 * The app's control icons, by role rather than by file name, so every close,
 * back and send is the same drawing. (The name is from when they were LED
 * bitmaps.)
 *
 * Decorative: the button around it carries the accessibility label. Inside a
 * CircleButton it takes the accent while pressed, via `GlyphLitContext`.
 */
import { createContext, memo, useContext } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePalette } from "../appearance";

export type DotGlyphName =
  | "menu"
  | "close"
  | "back"
  | "compose"
  | "plus"
  | "pause"
  | "play"
  | "gear"
  | "chevron-down"
  | "up"
  | "down"
  | "send";

const ICONS: Record<DotGlyphName, keyof typeof Ionicons.glyphMap> = {
  menu: "menu-outline",
  close: "close",
  back: "chevron-back",
  compose: "create-outline",
  plus: "add",
  pause: "pause",
  play: "play",
  gear: "settings-outline",
  "chevron-down": "chevron-down",
  up: "arrow-up",
  down: "arrow-down",
  send: "arrow-up",
};

/** Callers size for a 7-dot bitmap that filled its box; an icon needs more room to read the same. */
const OPTICAL = 1.4;

/** Set by a pressable parent (CircleButton) so its glyph lights under the finger. */
export const GlyphLitContext = createContext<string | null>(null);

interface DotGlyphProps {
  name: DotGlyphName;
  size?: number;
  color?: string;
}

function DotGlyphView({ name, size = 18, color }: DotGlyphProps) {
  const palette = usePalette();
  const litColor = useContext(GlyphLitContext);
  return (
    <Ionicons
      name={ICONS[name]}
      size={Math.round(size * OPTICAL)}
      color={color ?? litColor ?? palette.color.text}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export const DotGlyph = memo(DotGlyphView);
