import { useSyncExternalStore } from "react";

import type { EqualizerCurve } from "@synq/db";
import { equalizerCurveFrom } from "@synq/db";

import { readJson, writeJson } from "~/lib/kv";
import { FLAT } from "./curves";

const STORAGE_KEY = "synq.equalizer";

/**
 * The global equalizer, a preference (the kv store, like the accent): what
 * albums and songs follow by default. Off, nothing is equalized anywhere,
 * whatever albums and songs say, so it compares with and without in a tap.
 */
export interface GlobalEqualizer {
  readonly enabled: boolean;
  readonly curve: EqualizerCurve;
}

const DEFAULTS = { curve: FLAT, enabled: true } satisfies GlobalEqualizer;

function booleanOr(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

/** Stored values checked field by field, so a bad value can't crash launch. */
function decode(stored: unknown) {
  if (typeof stored !== "object" || stored === null) return DEFAULTS;
  return {
    curve: equalizerCurveFrom(Reflect.get(stored, "curve")) ?? FLAT,
    enabled: booleanOr(Reflect.get(stored, "enabled"), DEFAULTS.enabled),
  } satisfies GlobalEqualizer;
}

let current = readJson(STORAGE_KEY, decode);
const listeners = new Set<() => void>();

export function getGlobalEqualizer() {
  return current;
}

export function setGlobalEqualizer(change: Partial<GlobalEqualizer>) {
  current = { ...current, ...change };
  writeJson(STORAGE_KEY, current);
  for (const listener of listeners) listener();
}

export function subscribeGlobalEqualizer(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useGlobalEqualizer() {
  return useSyncExternalStore(subscribeGlobalEqualizer, getGlobalEqualizer);
}
