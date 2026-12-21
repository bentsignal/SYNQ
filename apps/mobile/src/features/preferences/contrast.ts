import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * iOS's Increase Contrast (Settings → Accessibility → Display & Text Size),
 * which React Native calls "darker system colors". It's read once at launch,
 * behind the splash, and followed while the app runs.
 */
let increased = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (next === increased) return;
  increased = next;
  for (const listener of listeners) listener();
}

/** Starts following the setting; call once at launch. */
export function followContrast() {
  AccessibilityInfo.isDarkerSystemColorsEnabled().then(set, () => set(false));
  AccessibilityInfo.addEventListener("darkerSystemColorsChanged", set);
}

export function getContrast() {
  return increased ? "increased" : "standard";
}

export function subscribeContrast(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useContrast() {
  return useSyncExternalStore(subscribeContrast, getContrast);
}
