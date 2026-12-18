import type { ComponentProps } from "react";
import { Host } from "@expo/ui";
import { useCSSVariable, useUniwind } from "uniwind";

import type { TokenName } from "~/features/preferences/palette";

/**
 * The scheme Uniwind draws this part of the app in: the system's, or the
 * player's dark one inside `PlayerTheme`.
 */
export function useScheme() {
  return useUniwind().theme === "light" ? "light" : "dark";
}

/**
 * `@expo/ui` Host in the scheme around it, tinted with the person's accent,
 * so SwiftUI controls match the Uniwind theme.
 */
export function NativeHost(props: ComponentProps<typeof Host>) {
  const accent = useNativeColor("--color-accent");
  return <Host colorScheme={useScheme()} seedColor={accent} {...props} />;
}

/** A theme color for SwiftUI modifiers and native views, which take plain color strings. */
export function useNativeColor(name: TokenName) {
  const value = useCSSVariable(name);
  return typeof value === "string" ? value : undefined;
}
