import { Easing, Platform, type TextStyle } from "react-native";
import { DUR, EASE } from "./motion";
import { DARK_COLORS, DARK_COMPOSER, DARK_STAGE, type Scheme } from "./palette";
import { approvalActionColors, fallbackGlassTokens } from "./materialTokens";

/**
 * Design tokens.
 *
 * Pine (dark) and Daylight (light), from `palette.ts`: flat surfaces, one
 * accent, and one raised card for the thing that needs you. Agent output is
 * read for long stretches, often one-handed and at night, so the canvas
 * recedes and the words carry the screen. Contrast floors are held by
 * `ui/themeContrast.test.ts`.
 *
 * The drawer sits one step off the conversation. Because the drawer is
 * revealed by sliding the conversation aside rather than covering it, that
 * difference is what separates the planes.
 */
export const theme = {
  /**
   * The dark palette (palette.ts holds the literals so a light variant
   * and accents can sit beside it). This static object is the default for
   * anything not yet reading `usePalette()` from ui/appearance.tsx.
   */
  color: DARK_COLORS,

  /** The composer: an opaque card with quiet inset chips. */
  composer: {
    radius: 22,
    ...DARK_COMPOSER,
  },

  /** Small labels and rules (`ui/stage/*`). */
  stage: {
    /** dash (rules), strip (panels), gridColor and fineColor (no texture: transparent). */
    ...DARK_STAGE,
    /** Canvas dot grid: spacing, dot radius, dot colour. */
    grid: 14,
    gridDot: 1,
    /** Strip/ticker texture: a finer grid. */
    fine: 5,
    /** Label type. */
    ledSize: 13,
    ledSpacing: 0,
    /** No glow. */
    glow: 0,
  },

  /** 4pt base grid. */
  space: (n: number) => n * 4,

  /**
   * Single horizontal gutter for every top-level surface. The drawer header,
   * its chips and list, and the conversation's top bar and composer all sit on
   * this one rail, so controls stay aligned as the drawer slides.
   */
  gutter: 20,

  /**
   * Single vertical step between the drawer's stacked sections.
   *
   * "Connected Apps" to the agent pills, the pills to the project selector, the
   * selector to "Latest chats" — each of those was its own number before (12,
   * 12, 20), so the column read as three loosely related blocks rather than one
   * list. Lives here rather than in `Sidebar.tsx` because `ProjectSelect` sits
   * in that column too and has to keep the same rhythm from another file.
   */
  sectionGap: 16,

  /**
   * Vertical inset from the safe area to the first row of controls. The drawer
   * header and the conversation's top bar must both use this, or the title and
   * the hamburger it sits beside land on different lines as the drawer opens.
   */
  headerInset: 8,

  /**
   * Non-Apple fallback only. iOS 26/27 uses the native adaptive Liquid Glass
   * material, including the user's Clear/Tinted and accessibility preferences.
   * These values preserve the same hierarchy on web and Android: controls are
   * lighter than content, while composer/approval surfaces use regular-material
   * opacity for text legibility over a moving transcript.
   */
  glass: fallbackGlassTokens,

  /** Approval actions keep explicit contrast even over adaptive glass. */
  approval: approvalActionColors,

  /**
   * `composer` is half of `size.composerCollapsed`, which is what makes the
   * resting composer a true stadium rather than a rounded rectangle. Keep the
   * two in step: a radius below half the height reads as a slightly squared
   * box, which is exactly how this control looked beside its peers before.
   */
  radius: { sm: 8, md: 14, lg: 18, composer: 32, pane: 34, pill: 11 },

  /**
   * Control heights.
   *
   * `control` is the whole top bar — the hamburger, the selector pills, and the
   * drawer header that has to line up with them — and it is deliberately the
   * same 44 as `touch`. It used to be 38 and lean on `hitSlop` for the
   * difference, which satisfies the tap target but not the eye: the controls
   * read as small for the surface they sit on, and an invisible slop cannot fix
   * that. Sizing them at the minimum instead means the visible control is the
   * touch target.
   */
  size: {
    control: 44,
    chip: 40,
    /**
     * Resting composer: one row, text inline between the two buttons.
     * 64 = button (40) + inset (12) top and bottom, so the buttons sit
     * centred when collapsed and in the corners once it grows.
     */
    composerCollapsed: 64,
    /** Minimum text area + top inset + action row + padding and border. */
    composerResting: 126,
    composerButton: 40,
    /** Inset from the pill's edge to each action button. */
    composerInset: 12,
    orb: 44,
    /** Apple HIG minimum touch target. */
    touch: 44,
  },

  font: {
    tiny: 11,
    small: 13,
    body: 15,
    title: 17,
    greeting: 20,
  },

  /**
   * Display family, for the wordmark only (`ui/Logo.tsx`), matching the app
   * icon. Headlines use `headlineFace`.
   *
   * Bitcount Prop Single is a dot-matrix face: it carries the brand but is
   * unreadable in a paragraph.
   *
   * Only applied once `useFonts` reports loaded. Naming an unloaded family on
   * iOS silently falls back with different metrics, which shifts layout after
   * the font arrives.
   */
  display: {
    regular: "BitcountPropSingle_400Regular",
    semibold: "BitcountPropSingle_600SemiBold",
    bold: "BitcountPropSingle_700Bold",
  },

  line: {
    body: 22,
    greeting: 28,
  },

  /** Named so transitions never use `all` and share one curve. */
  motion: {
    fast: 120,
    base: 200,
    /** GG Coder durations (`--dur-*`), from motion.ts. */
    ...DUR,
  },

  /** GG Coder curves as bezier control points; `Easing.bezier(...theme.curve.out)`. */
  curve: EASE,

  /**
   * One shared curve. Decelerating, so a control arrives and settles rather
   * than stopping dead — which is what makes a resize read as smooth.
   */
  easing: Easing.bezier(0.22, 1, 0.36, 1),
} as const;

/**
 * Lighten (ratio > 0) or darken (ratio < 0) a hex colour.
 * Used to build the orb's gloss from a single provider colour, so adding a
 * provider never requires hand-picking a gradient.
 */
export function shade(hex: string, ratio: number): string {
  const value = hex.replace("#", "");
  const normalised =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  const num = Number.parseInt(normalised, 16);
  if (Number.isNaN(num)) return hex;

  const channel = (shift: number) => {
    const base = (num >> shift) & 0xff;
    const next = ratio >= 0 ? base + (255 - base) * ratio : base * (1 + ratio);
    return Math.round(Math.min(255, Math.max(0, next)));
  };

  return `#${[channel(16), channel(8), channel(0)]
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;
}

const SERIF = Platform.select({ ios: "ui-serif", default: "serif" });

/** Headlines: the system serif in Pine, the system sans in Daylight. */
export function headlineFace(scheme: Scheme): TextStyle {
  return scheme === "dark"
    ? { fontFamily: SERIF, fontWeight: "500", letterSpacing: -0.3 }
    : { fontWeight: "600", letterSpacing: -0.5 };
}

/** An agent's prose, on the same split. */
export function proseFace(scheme: Scheme): {
  fontFamily?: string;
  fontSize: number;
  lineHeight: number;
} {
  return scheme === "dark"
    ? { fontFamily: SERIF, fontSize: 18, lineHeight: 27 }
    : { fontSize: 17, lineHeight: 26 };
}
