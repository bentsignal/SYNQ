import { useSyncExternalStore } from "react";

import type { EqualizerCurve } from "@synq/db";
import { equalizerCurveFrom } from "@synq/db";

import { readJson, writeJson } from "~/lib/kv";

const STORAGE_KEY = "synq.equalizer.presets";

/** A curve someone saved under a name, listed with the built-in presets. */
export interface SavedPreset {
  readonly id: string;
  readonly name: string;
  readonly curve: EqualizerCurve;
}

function stringOr(value: unknown) {
  return typeof value === "string" ? value : null;
}

function decodePreset(stored: unknown) {
  if (typeof stored !== "object" || stored === null) return [];
  const id = stringOr(Reflect.get(stored, "id"));
  const name = stringOr(Reflect.get(stored, "name"));
  const curve = equalizerCurveFrom(Reflect.get(stored, "curve"));
  if (id === null || name === null || curve === null) return [];
  return [{ curve, id, name } satisfies SavedPreset];
}

/** Stored presets checked one by one, so a bad entry drops only itself. */
function decode(stored: unknown) {
  return Array.isArray(stored) ? stored.flatMap(decodePreset) : [];
}

let current = readJson(STORAGE_KEY, decode);
const listeners = new Set<() => void>();

function write(next: SavedPreset[]) {
  current = next;
  writeJson(STORAGE_KEY, current);
  for (const listener of listeners) listener();
}

export function getSavedPresets() {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSavedPresets() {
  return useSyncExternalStore(subscribe, getSavedPresets);
}

/** The saved preset with this name, ignoring case and outer spaces. */
export function savedPresetNamed(name: string) {
  const key = name.trim().toLocaleLowerCase();
  return current.find((preset) => preset.name.toLocaleLowerCase() === key);
}

/** Saves `curve` as `name`, replacing a saved preset with that name. */
export function savePreset(name: string, curve: EqualizerCurve) {
  const trimmed = name.trim();
  const existing = savedPresetNamed(trimmed);
  const id =
    existing?.id ??
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  write([
    ...current.filter((preset) => preset.id !== id),
    { curve, id, name: trimmed },
  ]);
}

export function deletePreset(id: string) {
  write(current.filter((preset) => preset.id !== id));
}
