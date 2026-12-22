import type {
  NavigationProp,
  NavigationState,
  ParamListBase,
} from "expo-router/react-navigation";
import { useEffect } from "react";
import { useNavigation } from "expo-router";

import { onLibraryErased } from "~/features/backup/backup";
import { rootOnly } from "./root-only";

/**
 * Takes this tab's stack back to its root screen when the library is
 * erased, so the tab doesn't come back on a page for music that's gone.
 * Call it from the stack's root screen. A reset rather than `popToTop`:
 * dispatched from the root screen, `popToTop` pops from that screen, which
 * does nothing.
 */
export function usePopToRootOnErase() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  // eslint-disable-next-line no-restricted-syntax -- Erasing happens in Settings, outside this tab and outside React; the stack has to change while the tab is out of view, so this listens for as long as the stack is mounted.
  useEffect(
    () =>
      onLibraryErased(() => {
        const root = rootOnly<NavigationState>(navigation.getState());
        if (root !== null) navigation.reset(root);
      }),
    [navigation],
  );
}
