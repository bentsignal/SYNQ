import type { ThemeId } from "./themes.ts";

/**
 * Every color SYNQ draws with, for light and dark, at standard contrast and
 * with Increase Contrast on (Settings → Accessibility → Display & Text
 * Size). `global.css` holds the standard values Uniwind starts with;
 * `applyTheme` swaps in the person's accent and their contrast setting.
 *
 * Built on Apple's system colors, then raised where Apple's fall short of
 * WCAG: text and accents are at least 4.5:1 on every surface they sit on
 * (7:1 with Increase Contrast), and `subtle` (chevrons, placeholders, an
 * unselected circle) at least 3:1 (4.5:1). `palette.test.ts` checks every
 * pair, for every accent.
 */

export type Scheme = "light" | "dark";
export type Contrast = "standard" | "increased";

export const SCHEMES = ["light", "dark"] as const satisfies Scheme[];
export const CONTRASTS = [
  "standard",
  "increased",
] as const satisfies Contrast[];

export interface Tokens {
  "--color-background": string;
  /** Behind grouped forms (Settings), so their cells stand out. */
  "--color-background-grouped": string;
  /** A sheet's own background (SwiftUI's for a form in a sheet), and cards. */
  "--color-background-elevated": string;
  "--color-background-elevated-2": string;
  "--color-foreground": string;
  "--color-muted": string;
  "--color-subtle": string;
  "--color-separator": string;
  "--color-fill": string;
  "--color-accent": string;
  "--color-on-accent": string;
  "--color-destructive": string;
  /** A swipe action that isn't the accent or destructive (systemGray2). */
  "--color-action": string;
}

export type TokenName = keyof Tokens;

type Neutrals = Omit<Tokens, "--color-accent" | "--color-on-accent">;

const NEUTRALS = {
  dark: {
    standard: {
      // 2.5.2's near-black, and iOS's dark grays above it.
      "--color-background": "#141414",
      "--color-background-grouped": "#141414",
      "--color-background-elevated": "#1c1c1e",
      "--color-background-elevated-2": "#2c2c2e",
      "--color-foreground": "#ffffff",
      "--color-muted": "rgba(235, 235, 245, 0.6)",
      "--color-subtle": "rgba(235, 235, 245, 0.4)",
      "--color-separator": "rgba(84, 84, 88, 0.65)",
      "--color-fill": "rgba(118, 118, 128, 0.24)",
      "--color-destructive": "#ff453a",
      "--color-action": "#636366",
    },
    increased: {
      "--color-background": "#141414",
      "--color-background-grouped": "#141414",
      "--color-background-elevated": "#242426",
      "--color-background-elevated-2": "#363638",
      "--color-foreground": "#ffffff",
      "--color-muted": "rgba(235, 235, 245, 0.86)",
      "--color-subtle": "rgba(235, 235, 245, 0.64)",
      "--color-separator": "rgba(124, 124, 130, 0.9)",
      "--color-fill": "rgba(118, 118, 128, 0.4)",
      "--color-destructive": "#ff9081",
      "--color-action": "#636366",
    },
  },
  light: {
    standard: {
      "--color-background": "#ffffff",
      "--color-background-grouped": "#f2f2f7",
      "--color-background-elevated": "#f2f2f7",
      "--color-background-elevated-2": "#e5e5ea",
      "--color-foreground": "#000000",
      "--color-muted": "rgba(60, 60, 67, 0.78)",
      "--color-subtle": "rgba(60, 60, 67, 0.6)",
      "--color-separator": "rgba(60, 60, 67, 0.29)",
      "--color-fill": "rgba(118, 118, 128, 0.12)",
      "--color-destructive": "#d70015",
      "--color-action": "#8e8e93",
    },
    increased: {
      "--color-background": "#ffffff",
      "--color-background-grouped": "#ebebf0",
      "--color-background-elevated": "#ebebf0",
      "--color-background-elevated-2": "#dcdce1",
      "--color-foreground": "#000000",
      "--color-muted": "#3c3c43",
      "--color-subtle": "rgba(60, 60, 67, 0.82)",
      "--color-separator": "rgba(60, 60, 67, 0.6)",
      "--color-fill": "rgba(118, 118, 128, 0.24)",
      "--color-destructive": "#a00004",
      "--color-action": "#6c6c70",
    },
  },
} as const satisfies Record<Scheme, Record<Contrast, Neutrals>>;

interface AccentSet {
  /** 2.5.2's pastel, as it has always looked. */
  dark: string;
  /** Lighter, for 7:1 on the dark grays. */
  darkIncreased: string;
  /** The same hue, deeper and a little richer, for 4.5:1 on white. */
  light: string;
  /** Deeper still, for 7:1. */
  lightIncreased: string;
}

/**
 * Each theme's accent in every mode: 2.5.2's pastel in dark, and the same
 * hue at the lightness (Oklch) each mode needs, the way iOS's own tints
 * deepen in light mode and with Increase Contrast.
 */
export const ACCENTS = {
  blue: {
    dark: "#77adf8",
    darkIncreased: "#aed0ff",
    light: "#086ad6",
    lightIncreased: "#004490",
  },
  purple: {
    dark: "#a888ec",
    darkIncreased: "#d5c5ff",
    light: "#8548e0",
    lightIncreased: "#6010b2",
  },
  pink: {
    dark: "#f6ace5",
    darkIncreased: "#ffb8ee",
    light: "#ab4499",
    lightIncreased: "#7f146f",
  },
  red: {
    dark: "#ff8585",
    darkIncreased: "#ffbdba",
    light: "#d90835",
    lightIncreased: "#91001f",
  },
  orange: {
    dark: "#efa28a",
    darkIncreased: "#ffc0ac",
    light: "#b64b28",
    lightIncreased: "#832500",
  },
  yellow: {
    dark: "#eddd92",
    darkIncreased: "#eddd92",
    light: "#7e6c00",
    lightIncreased: "#524600",
  },
  mint: {
    dark: "#61ae7f",
    darkIncreased: "#90deac",
    light: "#007d47",
    lightIncreased: "#00512d",
  },
} as const satisfies Record<ThemeId, AccentSet>;

/** Text and symbols on the accent: near-black on the pastels, white on the deep ones. */
const ON_ACCENT = {
  dark: "#141414",
  light: "#ffffff",
} as const satisfies Record<Scheme, string>;

/** The theme's accent in this mode. */
export function accentFor(theme: ThemeId, scheme: Scheme, contrast: Contrast) {
  const accents = ACCENTS[theme];
  if (scheme === "dark") {
    return contrast === "increased" ? accents.darkIncreased : accents.dark;
  }
  return contrast === "increased" ? accents.lightIncreased : accents.light;
}

export function onAccentFor(scheme: Scheme) {
  return ON_ACCENT[scheme];
}

/** Every token for this accent and mode. */
export function paletteFor(theme: ThemeId, scheme: Scheme, contrast: Contrast) {
  return {
    ...NEUTRALS[scheme][contrast],
    "--color-accent": accentFor(theme, scheme, contrast),
    "--color-on-accent": onAccentFor(scheme),
  } satisfies Tokens;
}

/**
 * The full player keeps a dark look in light mode too, as Apple Music's
 * does: white text over colors from the cover. Its backdrop is never
 * brighter than `PLAYER_BACKDROP_MAX_LUMINANCE` (relative luminance), so
 * white is at least 7:1 over it, and its gray text is brighter than the
 * app's so it's at least 4.5:1 (7:1 with Increase Contrast, which also
 * dims the backdrop further).
 */
export const PLAYER_BACKDROP_MAX_LUMINANCE = {
  standard: 0.1,
  increased: 0.05,
} as const satisfies Record<Contrast, number>;

/** What the player changes from the dark palette. */
export const PLAYER_TOKENS = {
  standard: {
    "--color-muted": "rgba(235, 235, 245, 0.82)",
    "--color-subtle": "rgba(235, 235, 245, 0.58)",
  },
  increased: {
    "--color-muted": "rgba(235, 235, 245, 0.86)",
    "--color-subtle": "rgba(235, 235, 245, 0.64)",
  },
} as const satisfies Record<Contrast, Partial<Tokens>>;
