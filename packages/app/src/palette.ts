/**
 * Palettes: every colour token that changes with the user's appearance
 * choice (light/dark mode and accent). Pure — no React Native — so the
 * contrast test can import it under `bun test`.
 *
 * `DARK` is Pine and `LIGHT` is Daylight; `theme.ts` reads its static colours
 * from `DARK`. The stored accent name "periwinkle" means each palette's own
 * accent (amber, forest): renaming it would reset everyone's saved choice.
 * Both palettes and every accent are held to `ui/themeContrast.test.ts`.
 */
import { approvalActionColors, fallbackGlassTokens } from "./materialTokens";
import type { AccentName, AppearanceMode } from "./appearancePreference";

export type Scheme = "light" | "dark";

interface AccentTokens {
  accent: string;
  /** Control-fill strength of the accent (a button that is *on*). */
  accentSoft: string;
  /** Ink on an accent fill. */
  onAccent: string;
}

export const ACCENTS: Record<Scheme, Record<AccentName, AccentTokens>> = {
  dark: {
    periwinkle: { accent: "#e9b872", accentSoft: "#3a2e1a", onAccent: "#241804" },
    coral: { accent: "#ffa08a", accentSoft: "#46241d", onAccent: "#2a0d06" },
    ocean: { accent: "#7cc8ff", accentSoft: "#15304a", onAccent: "#04182a" },
    violet: { accent: "#d0a8ff", accentSoft: "#38254f", onAccent: "#1c0a33" },
    mint: { accent: "#7ee8c8", accentSoft: "#163b31", onAccent: "#04241b" },
  },
  light: {
    periwinkle: { accent: "#1d6b50", accentSoft: "#ddebe3", onAccent: "#ffffff" },
    coral: { accent: "#b03a1a", accentSoft: "#fde3dc", onAccent: "#ffffff" },
    ocean: { accent: "#0b5e9f", accentSoft: "#dcecfa", onAccent: "#ffffff" },
    violet: { accent: "#7036b8", accentSoft: "#eee3fb", onAccent: "#ffffff" },
    mint: { accent: "#0c6a51", accentSoft: "#d8f2ea", onAccent: "#ffffff" },
  },
};

const DARK = {
  color: {
    bg: "#101714",
    drawer: "#141c18",
    surface: "#1b2420",
    surfaceRaised: "#212c27",
    surfacePressed: "#2a3530",
    border: "#2c3732",
    text: "#e8ebe4",
    textDim: "#a7b2aa",
    textFaint: "#98a39b",
    glyph: "#d3d9d1",
    placeholder: "#98a39b",
    ...ACCENTS.dark.periwinkle,
    success: "#9fd0ab",
    attention: "#e9b872",
    danger: "#eaa595",
    thought: "#a9c4b4",
    orb: "#e9b872",
  },
  composer: {
    fill: "#1b2420",
    border: "#2c3732",
    chip: "#2a3530",
    ink: "#d3d9d1",
    placeholder: "#98a39b",
  },
  stage: {
    dash: "#34413b",
    strip: "#1b2420",
    /** No dot texture in this look: DotGrid draws nothing on a transparent colour. */
    gridColor: "transparent",
    fineColor: "transparent",
  },
  /** Added and removed lines in a diff. */
  diff: { addFill: "#17291f", addText: "#9fd0ab", delFill: "#2d1d19", delText: "#eaa595" },
  /** Non-Apple glass fallback (materialTokens.ts holds the dark literals). */
  glass: fallbackGlassTokens,
  approval: approvalActionColors,
} as const;

const LIGHT: Widen<typeof DARK> = {
  color: {
    bg: "#f3f5f4",
    drawer: "#eaeeec",
    surface: "#eaeeec",
    surfaceRaised: "#ffffff",
    surfacePressed: "#dfe5e2",
    border: "#d5dbd8",
    text: "#1a1f1d",
    textDim: "#56605b",
    textFaint: "#5c6661",
    glyph: "#3a423e",
    placeholder: "#5c6661",
    ...ACCENTS.light.periwinkle,
    success: "#195a3f",
    attention: "#875200",
    danger: "#98311f",
    thought: "#4c5f55",
    orb: "#1d6b50",
  },
  composer: {
    fill: "#ffffff",
    border: "#dde3e0",
    chip: "#eaeeec",
    ink: "#3a423e",
    placeholder: "#5c6661",
  },
  stage: {
    dash: "#d0d7d3",
    strip: "#eaeeec",
    gridColor: "transparent",
    fineColor: "transparent",
  },
  diff: { addFill: "#ddebe3", addText: "#195a3f", delFill: "#f6e2dc", delText: "#98311f" },
  glass: {
    control: { fill: "rgba(234,238,236,0.78)", rim: "rgba(0,0,0,0.46)" },
    raised: { fill: "rgba(255,255,255,0.86)", rim: "rgba(0,0,0,0.5)" },
    fillActive: "rgba(0,0,0,0.08)",
    fillPressed: "rgba(0,0,0,0.07)",
    intensity: 55,
  },
  approval: {
    cardFill: "#1d4d3c",
    cardText: "#f4f8f5",
    cardDim: "#b9d2c6",
    well: "#163e30",
    allowFill: "#f4f8f5",
    allowText: "#14392c",
    rejectFill: "#2b5f4c",
    rejectRim: "#b9d2c6",
    rejectText: "#f4f8f5",
  },
};

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

export interface Palette extends Widen<typeof DARK> {
  scheme: Scheme;
  /** A resting card or field outline: quiet, so a selected one (accent) stands out. */
  outline: { borderWidth: number; borderStyle: "solid"; borderColor: string };
  /** The card a sheet's content sits in: one rounded, clipped raised surface. */
  sheetCard: { backgroundColor: string; borderRadius: number; overflow: "hidden" };
}

function build(scheme: Scheme, tokens: Widen<typeof DARK>): Palette {
  return {
    scheme,
    ...tokens,
    outline: { borderWidth: 1, borderStyle: "solid", borderColor: tokens.stage.dash },
    // 18 = theme.radius.lg (theme.ts imports react-native, so not importable here).
    sheetCard: {
      backgroundColor: tokens.color.surfaceRaised,
      borderRadius: 18,
      overflow: "hidden",
    },
  };
}

/** Pine. The default for anything not themed. */
export const DARK_PALETTE: Palette = build("dark", DARK);
export const LIGHT_PALETTE: Palette = build("light", LIGHT);

/** Literal dark colours, for theme.ts's static `theme.color`. */
export const DARK_COLORS = DARK.color;
export const DARK_COMPOSER = DARK.composer;
export const DARK_STAGE = DARK.stage;

export function resolveScheme(mode: AppearanceMode, system: Scheme | null | undefined): Scheme {
  if (mode === "system") return system === "light" ? "light" : "dark";
  return mode;
}

function mix(from: string, to: string, t: number): string {
  const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(from, at) * (1 - t) + channel(to, at) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Dark or light ink for a label on `fill`, whichever contrasts more. */
export function inkOn(fill: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(fill) ?? /^rgba?\((\d+)\D+(\d+)\D+(\d+)/.exec(fill);
  if (!m) return "#101714";
  const rgb =
    m.length === 2
      ? [0, 2, 4].map((at) => Number.parseInt(m[1]!.slice(at, at + 2), 16))
      : [m[1], m[2], m[3]].map(Number);
  const [r = 0, g = 0, b = 0] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#101714" : "#ffffff";
}

function withAccent(base: Palette, tokens: AccentTokens): Palette {
  return {
    ...base,
    color: { ...base.color, ...tokens, orb: tokens.accent },
    approval:
      base.scheme === "dark"
        ? { ...base.approval, allowFill: tokens.accent, allowText: tokens.onAccent }
        : {
            ...base.approval,
            cardFill: tokens.accent,
            cardText: tokens.onAccent,
            cardDim: tokens.onAccent,
            well: mix(tokens.accent, "#000000", 0.2),
            allowText: mix(tokens.accent, "#000000", 0.3),
            rejectFill: mix(tokens.accent, "#000000", 0.35),
          },
  };
}

function accentsOf(base: Palette, scheme: Scheme): Record<AccentName, Palette> {
  const a = ACCENTS[scheme];
  return {
    periwinkle: base,
    coral: withAccent(base, a.coral),
    ocean: withAccent(base, a.ocean),
    violet: withAccent(base, a.violet),
    mint: withAccent(base, a.mint),
  };
}

/** Every palette built once, so a palette's identity is stable (style caches key on it). */
const PALETTES: Record<Scheme, Record<AccentName, Palette>> = {
  dark: accentsOf(DARK_PALETTE, "dark"),
  light: accentsOf(LIGHT_PALETTE, "light"),
};

export function resolvePalette(scheme: Scheme, accent: AccentName): Palette {
  return PALETTES[scheme][accent];
}

/**
 * Wrap a StyleSheet factory so each palette builds its sheet once. Components
 * call `makeStyles(usePalette())` every render and get the cached sheet back,
 * so a style object's identity only changes when the palette does.
 */
export function themedStyles<T>(factory: (p: Palette) => T): (p: Palette) => T {
  const cache = new WeakMap<Palette, T>();
  return (p) => {
    const hit = cache.get(p);
    if (hit !== undefined) return hit;
    const built = factory(p);
    cache.set(p, built);
    return built;
  };
}
