import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { NativeModule, requireNativeModule } from "expo";

import type {
  AudioEventName,
  AudioEvents,
  EqualizerUpdate,
  PlaybackState,
  Progress,
  RepeatMode,
  SetQueueOptions,
  Track,
  TransitionSettings,
} from "./types.ts";
import { createSnapshotStore } from "./store.ts";

export type * from "./types.ts";
export {
  RoutePickerButton,
  type RoutePickerButtonProps,
} from "./route-picker.tsx";

declare class SynqAudioModule extends NativeModule<AudioEvents> {
  setQueue(tracks: readonly Track[], options: SetQueueOptions): Promise<void>;
  insert(tracks: readonly Track[], index: number | null): Promise<void>;
  remove(indices: readonly number[]): Promise<void>;
  move(from: number, to: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  toggle(): Promise<void>;
  seekTo(positionMs: number): Promise<boolean>;
  next(): Promise<boolean>;
  previous(): Promise<boolean>;
  skipTo(index: number): Promise<boolean>;
  setRepeatMode(mode: RepeatMode): Promise<void>;
  getState(): Promise<PlaybackState>;
  getQueue(): Promise<{ tracks: Track[]; index: number | null }>;
  /** Missing in binaries built before the equalizer. */
  setEqualizers?(updates: readonly EqualizerUpdate[]): Promise<void>;
  /** Missing in binaries built before Siri. */
  takeExternalPlay?(): string | null;
  /** Missing in binaries built before crossfade (and real gapless). */
  setTransitions?(settings: TransitionSettings): Promise<void>;
}

const native = requireNativeModule<SynqAudioModule>("SynqAudio");

/** Each equalizer band's center, in hertz. */
export const EQUALIZER_FREQUENCIES = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
] as const;

/** What a band or the preamp can be set to, in decibels. */
export const EQUALIZER_RANGE_DB = 12;

/** Whether this binary's native side can equalize (built with it). */
export const supportsEqualizer = typeof native.setEqualizers === "function";

/**
 * Changes the equalizer of queued tracks by id, without a gap: the playing
 * and preloaded tracks change at once. Does nothing where unsupported.
 */
export function setEqualizers(updates: readonly EqualizerUpdate[]) {
  if (updates.length === 0) return Promise.resolve();
  return native.setEqualizers?.(updates) ?? Promise.resolve();
}

/** The longest crossfade native takes, in milliseconds. */
export const MAX_CROSSFADE_MS = 12_000;

/** Whether this binary's native side can crossfade (built with it). */
export const supportsCrossfade = typeof native.setTransitions === "function";

/**
 * How tracks join: gapless, or crossfaded. Applies from the next track
 * change on. Does nothing where unsupported.
 */
export function setTransitions(settings: TransitionSettings) {
  return native.setTransitions?.(settings) ?? Promise.resolve();
}

/**
 * What JavaScript needs to take over the queue native code last played (Siri,
 * which can start playback before JavaScript runs), once: the string native
 * code gave, or null when there is none or the binary predates it.
 */
export function takeExternalPlay() {
  return native.takeExternalPlay?.() ?? null;
}

/**
 * Replaces the queue. If the track at `startIndex` is the one playing (same
 * id), it keeps playing without a gap; use this to apply a new shuffle order.
 */
export function setQueue(
  tracks: readonly Track[],
  options: SetQueueOptions = {},
) {
  return native.setQueue(tracks, options);
}

/** Inserts before `index` (default: the end). The current track keeps playing. */
export function insert(tracks: readonly Track[], index?: number) {
  return native.insert(tracks, index ?? null);
}

/** Removes entries. Removing the current one plays the entry that takes its place. */
export function remove(indices: readonly number[]) {
  return native.remove(indices);
}

export function move(from: number, to: number) {
  return native.move(from, to);
}

export function play() {
  return native.play();
}

export function pause() {
  return native.pause();
}

export function toggle() {
  return native.toggle();
}

/** Resolves false when nothing is loaded. */
export function seekTo(positionMs: number) {
  return native.seekTo(positionMs);
}

/** Resolves false at the end of the queue (repeat off). */
export function next() {
  return native.next();
}

/**
 * Restarts the track after 3 seconds of it (or on the first entry), else goes
 * back.
 */
export function previous() {
  return native.previous();
}

/** Resolves false for an invalid index. */
export function skipTo(index: number) {
  return native.skipTo(index);
}

export function setRepeatMode(mode: RepeatMode) {
  return native.setRepeatMode(mode);
}

export function getState() {
  return native.getState();
}

export function getQueue() {
  return native.getQueue();
}

/**
 * Subscribes to a native event. `progress` is only produced while it has a
 * listener.
 */
export function addListener<E extends AudioEventName>(
  event: E,
  listener: AudioEvents[E],
) {
  return native.addListener(event, listener);
}

const idleState = {
  status: "idle",
  index: null,
  trackId: null,
  positionMs: 0,
  durationMs: 0,
  repeatMode: "off",
  queueLength: 0,
} satisfies PlaybackState;

const stateStore = createSnapshotStore<PlaybackState>(
  {
    listen(set) {
      const subscription = addListener("state", set);
      return () => subscription.remove();
    },
    read: getState,
  },
  idleState,
);

/**
 * In the background nothing shows the position, though a player left open
 * stays subscribed while the phone is locked: progress stops there, and is
 * read again on the way back.
 */
const foreground = {
  isOpen: () => AppState.currentState !== "background",
  watch(onChange: () => void) {
    const subscription = AppState.addEventListener("change", onChange);
    return () => subscription.remove();
  },
};

const progressStore = createSnapshotStore<Progress>(
  {
    listen(set) {
      const progress = addListener("progress", set);
      const state = addListener("state", ({ positionMs, durationMs }) =>
        set({ positionMs, durationMs }),
      );
      return () => {
        progress.remove();
        state.remove();
      };
    },
    read: () =>
      getState().then(({ positionMs, durationMs }) => ({
        positionMs,
        durationMs,
      })),
  },
  { positionMs: 0, durationMs: 0 },
  foreground,
);

/** The latest playback state; re-renders on state events only. */
export function usePlaybackState() {
  return useSyncExternalStore(stateStore.subscribe, stateStore.getSnapshot);
}

/** Position and duration, about twice a second while playing in the foreground. */
export function useProgress() {
  return useSyncExternalStore(
    progressStore.subscribe,
    progressStore.getSnapshot,
  );
}
