import { Uniwind } from "uniwind";

import type { Contrast } from "./palette";
import type { ThemeId } from "./themes";
import { paletteFor, SCHEMES } from "./palette";

/**
 * Sets every color token for both of Uniwind's schemes: the person's accent,
 * at the contrast iOS asks for. Uniwind picks the scheme from the system.
 */
export function applyTheme(id: ThemeId, contrast: Contrast) {
  for (const scheme of SCHEMES) {
    Uniwind.updateCSSVariables(scheme, { ...paletteFor(id, scheme, contrast) });
  }
}
