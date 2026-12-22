import { useSyncExternalStore } from "react";

import type { CrossfadeSettings } from "./settings";
import { readJson, writeJson } from "~/lib/kv";
import { crossfadeFrom } from "./settings";

const STORAGE_KEY = "synq.crossfade";

let current = readJson(STORAGE_KEY, crossfadeFrom);
const listeners = new Set<() => void>();

export function getCrossfade() {
  return current;
}

export function setCrossfade(change: Partial<CrossfadeSettings>) {
  current = crossfadeFrom({ ...current, ...change });
  writeJson(STORAGE_KEY, current);
  for (const listener of listeners) listener();
}

export function subscribeCrossfade(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCrossfade() {
  return useSyncExternalStore(subscribeCrossfade, getCrossfade);
}
