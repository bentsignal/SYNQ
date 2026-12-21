import { Uniwind } from "uniwind";

import type { Contrast } from "./palette";
import type { ThemeId } from "./themes";
import { paletteFor, SCHEMES } from "./palette";

export const APPEARANCE_MODES = ["automatic", "light", "dark"] as const;

/** Settings → Theme: follow the system, or always light or dark. */
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return APPEARANCE_MODES.some((mode) => mode === value);
}

/**
 * Sets the scheme for Uniwind and UIKit both: Uniwind overrides the app's
 * windows, so native bars, sheets, and SwiftUI follow it too.
 */
export function applyAppearance(mode: AppearanceMode) {
  Uniwind.setTheme(mode === "automatic" ? "system" : mode);
}

/**
 * Sets every color token for both of Uniwind's schemes: the person's accent,
 * at the contrast iOS asks for. Uniwind picks the scheme (`applyAppearance`).
 */
export function applyTheme(id: ThemeId, contrast: Contrast) {
  for (const scheme of SCHEMES) {
    Uniwind.updateCSSVariables(scheme, { ...paletteFor(id, scheme, contrast) });
  }
}
