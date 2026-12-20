import { ACCENTS } from "./palette.ts";

/**
 * SYNQ's themes, 2.5.2's pastel accents with blue (the default) first.
 * `palette.ts` has each one's color in every mode.
 */
export const THEMES = [
  { id: "blue", name: "Blue" },
  { id: "purple", name: "Purple" },
  { id: "pink", name: "Pink" },
  { id: "red", name: "Red" },
  { id: "orange", name: "Orange" },
  { id: "yellow", name: "Yellow" },
  { id: "mint", name: "Mint" },
] as const satisfies readonly { id: string; name: string }[];

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME = THEMES[0].id;

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

/**
 * The theme 2.5.2 stored as a hex color, if it's one of its accents (2.5.2
 * was always dark, so each is the theme's dark accent).
 */
export function themeFromLegacyColor(hex: string) {
  const normalized = hex.trim().toLowerCase();
  return THEMES.find((theme) => ACCENTS[theme.id].dark === normalized)?.id;
}

/** The theme's 2.5.2 accent, which Wi-Fi Transfer's dark web page shows. */
export function themeAccent(id: ThemeId) {
  return ACCENTS[id].dark;
}
