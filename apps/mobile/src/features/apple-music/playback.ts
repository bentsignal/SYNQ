import { useSyncExternalStore } from "react";
import { Alert } from "react-native";

import type { RepeatMode } from "@synq/audio";
import * as Audio from "@synq/audio";

import type { AppleMusicSong, AppleMusicStatus } from "./native";
import type { AppleMusicQueue } from "./queue";
import { getPlayerState, isPlaying } from "~/features/player/store";
import { errorFeedback } from "~/lib/haptics";
import { appleMusicNative } from "./native";
import {
  buildQueue,
  EMPTY_APPLE_MUSIC_QUEUE,
  indexOfSong,
  insertSongs,
  shuffleQueue,
  unshuffleQueue,
} from "./queue";

/**
 * Apple Music playback as JavaScript keeps it. SYNQ has two players, its
 * own engine for the library's files (`@synq/audio`) and the system's queue
 * player for Apple Music; one is `active` at a time, and the mini player,
 * the player, and the queue show and control that one. Starting either
 * pauses the other.
 */
export interface AppleMusicPlayback {
  /** Apple Music is what the player shows. */
  readonly active: boolean;
  readonly status: AppleMusicStatus;
  readonly queue: AppleMusicQueue<AppleMusicSong>;
  readonly shuffle: boolean;
  readonly repeat: RepeatMode;
}

/** Types a state built from parts. */
function playbackOf(fields: AppleMusicPlayback) {
  return fields;
}

let state = playbackOf({
  active: false,
  queue: EMPTY_APPLE_MUSIC_QUEUE,
  repeat: "off",
  shuffle: false,
  status: "idle",
});
const listeners = new Set<() => void>();

function setState(next: Partial<AppleMusicPlayback>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function getAppleMusicPlayback() {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Part of the Apple Music player's state; return primitives or parts as they are. */
export function useAppleMusicPlayback<Selected>(
  select: (playback: AppleMusicPlayback) => Selected,
) {
  return useSyncExternalStore(subscribe, () => select(state));
}

/** The song playing, or null. */
export function currentAppleMusicSong(playback: AppleMusicPlayback) {
  return playback.queue.songs[playback.queue.index] ?? null;
}

/** Whether Apple Music is the player in charge. */
export function appleMusicActive() {
  return state.active;
}

let listening = false;

/** Follows native from the first play on. */
function listen() {
  if (listening || appleMusicNative === null) return;
  listening = true;
  appleMusicNative.addListener("appleMusicState", (native) => {
    const index = indexOfSong(state.queue, native.songId);
    const queue =
      index === -1 || index === state.queue.index
        ? state.queue
        : { ...state.queue, index };
    // Started from somewhere else (the lock screen, a headphone button):
    // Apple Music takes the player back.
    if (isPlaying(native.status) && !state.active) {
      pauseLibraryPlayer();
      setState({ active: true, queue, status: native.status });
      return;
    }
    setState({ queue, status: native.status });
  });
  appleMusicNative.addListener("appleMusicError", ({ message }) => {
    errorFeedback();
    if (state.status === "loading") setState({ status: "paused" });
    Alert.alert("Couldn't Play", message);
  });
}

function pauseLibraryPlayer() {
  if (isPlaying(getPlayerState().status)) {
    void Audio.pause().catch(() => undefined);
  }
}

function failed(error: unknown) {
  errorFeedback();
  Alert.alert(
    "Couldn't Play",
    error instanceof Error ? error.message : String(error),
  );
}

function run(call: Promise<void> | undefined) {
  void call?.catch(failed);
}

/**
 * Plays Apple Music `songs` as a new queue, from `startIndex`. `shuffle`
 * as in the library's `playSongs`: true shuffles from a random song, false
 * plays in order, left out follows the shuffle setting. Tapping the song
 * that's already on keeps it going.
 */
/** A tap on the song Apple Music already has on (not a Play or Shuffle button). */
function isCurrentTap(
  songs: readonly AppleMusicSong[],
  { startIndex, shuffle }: PlayOptions,
) {
  if (!state.active || shuffle !== undefined || startIndex === undefined) {
    return false;
  }
  return currentAppleMusicSong(state)?.id === songs[startIndex]?.id;
}

interface PlayOptions {
  startIndex?: number;
  shuffle?: boolean;
}

export function playAppleMusic(
  songs: readonly AppleMusicSong[],
  { startIndex, shuffle }: PlayOptions = {},
) {
  if (appleMusicNative === null || songs.length === 0) return;
  listen();
  if (isCurrentTap(songs, { shuffle, startIndex })) {
    if (!isPlaying(state.status)) resumeAppleMusic();
    return;
  }
  const shuffled = shuffle ?? state.shuffle;
  const queue = buildQueue(songs, {
    shuffle: shuffled,
    startIndex: shuffle === true ? null : (startIndex ?? 0),
  });
  pauseLibraryPlayer();
  setState({ active: true, queue, shuffle: shuffled, status: "loading" });
  run(appleMusicNative.setRepeatMode(state.repeat));
  run(
    appleMusicNative.play(
      queue.songs.map((song) => song.id),
      queue.index,
    ),
  );
}

/** Play Next and Add to Queue: into Apple Music's queue while it's on, else they play. */
export function cueAppleMusic(
  songs: readonly AppleMusicSong[],
  place: "next" | "last",
) {
  if (appleMusicNative === null || songs.length === 0) return;
  if (!state.active || state.queue.index === -1) {
    playAppleMusic(songs, { shuffle: false });
    return;
  }
  const before = state.queue.songs.map((song) => song.id);
  const { after, queue } = insertSongs(state.queue, songs, place);
  setState({ queue });
  run(
    appleMusicNative.insert(
      songs.map((song) => song.id),
      after,
      before,
    ),
  );
}

export function resumeAppleMusic() {
  if (appleMusicNative === null) return;
  listen();
  pauseLibraryPlayer();
  setState({ active: true, status: "loading" });
  run(appleMusicNative.resume());
}

export function toggleAppleMusic() {
  if (appleMusicNative === null) return;
  if (isPlaying(state.status)) {
    setState({ status: "paused" });
    run(appleMusicNative.pause());
  } else {
    resumeAppleMusic();
  }
}

export function appleMusicNext() {
  run(appleMusicNative?.next());
}

export function appleMusicPrevious() {
  run(appleMusicNative?.previous());
}

/** Plays the queue's entry at `index`. */
export function playAppleMusicIndex(index: number) {
  const song = state.queue.songs[index];
  if (song === undefined || appleMusicNative === null) return;
  setState({ queue: { ...state.queue, index } });
  run(appleMusicNative.skipTo(song.id));
}

export function seekAppleMusic(positionMs: number) {
  return appleMusicNative === null
    ? Promise.resolve(false)
    : appleMusicNative.seekTo(positionMs).then(
        () => true,
        () => false,
      );
}

/** Drops everything after the song playing (the queue's Clear). */
export function clearAppleMusicUpNext() {
  const { queue } = state;
  if (queue.index === -1 || appleMusicNative === null) return;
  const songs = queue.songs.slice(0, queue.index + 1);
  const kept = new Set(songs);
  setState({
    queue: {
      index: queue.index,
      original: queue.original?.filter((song) => kept.has(song)) ?? null,
      songs,
    },
  });
  run(
    appleMusicNative.reorder(
      songs.map((song) => song.id),
      queue.index,
    ),
  );
}

/** Shuffle on and off around the song playing, which carries on. */
export function toggleAppleMusicShuffle() {
  const shuffle = !state.shuffle;
  const queue = shuffle
    ? shuffleQueue(state.queue)
    : unshuffleQueue(state.queue);
  setState({ queue, shuffle });
  if (queue.index === -1 || appleMusicNative === null) return;
  run(
    appleMusicNative.reorder(
      queue.songs.map((song) => song.id),
      queue.index,
    ),
  );
}

const NEXT_REPEAT = {
  all: "one",
  off: "all",
  one: "off",
} as const satisfies Record<RepeatMode, RepeatMode>;

export function cycleAppleMusicRepeat() {
  const repeat = NEXT_REPEAT[state.repeat];
  setState({ repeat });
  run(appleMusicNative?.setRepeatMode(repeat));
}

/**
 * The library's player is taking over: Apple Music pauses and hands the
 * player back.
 */
export function releaseAppleMusic() {
  if (!state.active) return;
  if (isPlaying(state.status)) run(appleMusicNative?.pause());
  setState({
    active: false,
    status: isPlaying(state.status) ? "paused" : state.status,
  });
}

interface Progress {
  positionMs: number;
  durationMs: number;
}

function progressOf(value: Progress) {
  return value;
}

let progress = progressOf({ durationMs: 0, positionMs: 0 });
const progressListeners = new Set<() => void>();
let progressSubscription: { remove(): void } | undefined;

function subscribeProgress(listener: () => void) {
  progressListeners.add(listener);
  if (progressSubscription === undefined && appleMusicNative !== null) {
    progressSubscription = appleMusicNative.addListener(
      "appleMusicProgress",
      (next) => {
        progress = next;
        for (const each of progressListeners) each();
      },
    );
    void appleMusicNative.getState().then(
      (now) => {
        progress = { durationMs: now.durationMs, positionMs: now.positionMs };
        for (const each of progressListeners) each();
      },
      () => undefined,
    );
  }
  return () => {
    progressListeners.delete(listener);
    if (progressListeners.size > 0) return;
    progressSubscription?.remove();
    progressSubscription = undefined;
  };
}

/** Where the Apple Music song is, while a screen shows it. */
export function useAppleMusicProgress() {
  return useSyncExternalStore(subscribeProgress, () => progress);
}
