import { useSyncExternalStore } from "react";

import { readJson, writeJson } from "~/lib/kv";

const STORAGE_KEY = "synq.appleMusic";

/** Apple Music as a source (Settings → Integrations), kept across launches. */
export interface AppleMusicSettings {
  /** Linked: its library is in SYNQ's and stays up to date. */
  readonly linked: boolean;
  /** Songs saved in SYNQ from Apple Music are added to the Apple Music library too. */
  readonly addToAppleMusic: boolean;
  /** Apple Music playlists already copied into SYNQ, by Apple Music id. */
  readonly importedPlaylists: readonly string[];
  /** When the library was last brought up to date (ms), or null. */
  readonly syncedAt: number | null;
}

const DEFAULTS = {
  addToAppleMusic: true,
  importedPlaylists: [],
  linked: false,
  syncedAt: null,
} satisfies AppleMusicSettings;

function booleanOr(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function numberOr(value: unknown, fallback: number | null) {
  return typeof value === "number" ? value : fallback;
}

function stringsOf(value: unknown) {
  return Array.isArray(value)
    ? value.filter((id) => typeof id === "string")
    : [];
}

function settingsFrom(stored: unknown) {
  if (typeof stored !== "object" || stored === null) return DEFAULTS;
  return {
    addToAppleMusic: booleanOr(
      Reflect.get(stored, "addToAppleMusic"),
      DEFAULTS.addToAppleMusic,
    ),
    importedPlaylists: stringsOf(Reflect.get(stored, "importedPlaylists")),
    linked: booleanOr(Reflect.get(stored, "linked"), false),
    syncedAt: numberOr(Reflect.get(stored, "syncedAt"), null),
  } satisfies AppleMusicSettings;
}

/** Types settings built from parts. */
function settingsOf(fields: AppleMusicSettings) {
  return fields;
}

let settings = settingsOf(readJson(STORAGE_KEY, settingsFrom));
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAppleMusicSettings() {
  return settings;
}

export function updateAppleMusicSettings(next: Partial<AppleMusicSettings>) {
  settings = { ...settings, ...next };
  writeJson(STORAGE_KEY, settings);
  for (const listener of listeners) listener();
}

export function useAppleMusicSetting<Key extends keyof AppleMusicSettings>(
  key: Key,
) {
  return useSyncExternalStore(subscribe, () => settings[key]);
}

/** What a sync is doing, for Settings → Integrations; null when idle. */
export interface SyncProgress {
  readonly phase: "reading" | "adding" | "playlists";
  readonly done: number;
  readonly total: number;
}

function progressOf(value: SyncProgress | null) {
  return value;
}

let progress = progressOf(null);
const progressListeners = new Set<() => void>();

export function setSyncProgress(next: SyncProgress | null) {
  progress = next;
  for (const listener of progressListeners) listener();
}

export function getSyncProgress() {
  return progress;
}

function subscribeProgress(listener: () => void) {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

export function useSyncProgress() {
  return useSyncExternalStore(subscribeProgress, () => progress);
}
