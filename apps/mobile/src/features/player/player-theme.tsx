import type { ReactNode } from "react";
import { ScopedTheme, ScopedVariables } from "uniwind";

import { useContrast } from "~/features/preferences/contrast";
import { PLAYER_TOKENS } from "~/features/preferences/palette";

/**
 * The full player's colors, in light mode too: the dark palette with
 * brighter grays, which read over any backdrop (palette.ts).
 */
export function PlayerTheme({ children }: { children: ReactNode }) {
  const variables = PLAYER_TOKENS[useContrast()];
  return (
    <ScopedTheme theme="dark">
      <ScopedVariables variables={variables}>{children}</ScopedVariables>
    </ScopedTheme>
  );
}
