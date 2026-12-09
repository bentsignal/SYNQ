import type { PlaybackState } from "@synq/audio";
import * as Audio from "@synq/audio";
import { findLikedPlaylistId } from "@synq/db";
import { getLegacyImport } from "@synq/db/legacy";

import type { StoredSession } from "./session";
import { libraryDb } from "~/features/library/database";
import { takeLegacySettings } from "~/features/library/legacy-settings";
import { readJson, writeJson } from "~/lib/kv";
import { native, resyncNative, tracksFor } from "./native-queue";
import { currentIndex, songIdOf } from "./queue-model";
import {
  decodeSession,
  encodeSession,
  queueFromSession,
  restoredPosition,
  sessionFromLegacy,
} from "./session";
import { loadSongs, setSongs } from "./songs";
import { getPlayerState, setPlayerState } from "./store";

/**
 * The session in the kv store: written on every native `state` event
 * (pause, track change), when the app leaves the foreground, and
 * every so often while playing; restored, paused, at launch.
 */
const SESSION_KEY = "synq.player.session";

let restoredPositionMs = 0;
/** The last state native reported, for the position. */
let lastNative: PlaybackState | undefined;

export function noteNativeState(state: PlaybackState) {
  lastNative = state;
}

/** The current entry's position, as native last reported it. */
function positionMs() {
  const { current } = getPlayerState();
  if (lastNative === undefined) return restoredPositionMs;
  if (current === null) return 0;
  return lastNative.trackId === current.key ? lastNative.positionMs : 0;
}

export function persist() {
  const state = getPlayerState();
  writeJson(
    SESSION_KEY,
    encodeSession(state.queue, {
      positionMs: Math.round(positionMs()),
      repeat: state.repeat,
      shuffle: state.shuffle,
      source: state.source,
    }),
  );
}

/** Asks native for the exact position, then saves. */
export function saveFromNative() {
  void Audio.getState()
    .then((state) => {
      lastNative = state;
      persist();
    })
    .catch(() => undefined);
}

/** 2.5.2's shuffle and repeat, from the import's own record. */
function legacyPreferences() {
  const imported = getLegacyImport(libraryDb());
  if (imported?.source !== "install") return null;
  const { settings } = imported;
  if (typeof settings !== "object" || settings === null) return null;
  const preferences = asUnknown(Reflect.get(settings, "preferences"));
  if (typeof preferences !== "object" || preferences === null) return null;
  return {
    repeat: Reflect.get(preferences, "repeat") === "all" ? "all" : "off",
    shuffle: Reflect.get(preferences, "shuffle") === true,
  } as const;
}

function asUnknown(value: unknown) {
  return value;
}

/**
 * The first launch of the 3.0 player takes over 2.5.2's queue, position,
 * source, Play Next count, shuffle and repeat (when this install was
 * 2.5.2). `restore` writes the session right away, so they're
 * taken once.
 */
function takeOverLegacySession() {
  return sessionFromLegacy({
    likedPlaylistId: findLikedPlaylistId(libraryDb()),
    preferences: legacyPreferences(),
    session: takeLegacySettings("session"),
  });
}

/**
 * Takes over a queue native is already playing (CarPlay started it, with or
 * without JavaScript running): `keys` are native's ids for the session's
 * entries, so the song playing carries on. Native then gets the queue as
 * JavaScript builds it, which adds equalizers and drops deleted songs.
 */
export function adoptSession(stored: StoredSession, keys: readonly string[]) {
  const songs = loadSongs(stored.songIds);
  const queue = queueFromSession(
    stored,
    (songId) => songs.has(songId),
    (index) => keys[index],
  );
  restoredPositionMs = restoredPosition(stored, queue);
  setSongs(songs);
  setPlayerState({
    queue,
    repeat: stored.repeat,
    shuffle: stored.shuffle,
    source: stored.source,
  });
  persist();
  if (queue.entries.length === 0) return;
  resyncNative();
  // Native keeps playing the same entry, so no state event says it is.
  void Audio.getState()
    .then((state) => {
      noteNativeState(state);
      const { queue: now } = getPlayerState();
      const known = now.entries.some((entry) => entry.key === state.trackId);
      setPlayerState({
        queue:
          known && state.trackId !== null
            ? { ...now, currentKey: state.trackId }
            : now,
        status: state.status,
      });
    })
    .catch(() => undefined);
}

/** Whether native's queue holds the session's songs, in order. */
function holdsSession(keys: readonly string[], stored: StoredSession) {
  return (
    keys.length > 0 &&
    keys.length === stored.songIds.length &&
    keys.every((key, index) => songIdOf(key) === stored.songIds[index])
  );
}

/**
 * Loads the last session into native, paused where it was. If native is
 * already playing it (CarPlay launched the app and played before React Native
 * started), it's taken over instead, so the music carries on.
 */
export function restoreSession() {
  const stored =
    readJson(SESSION_KEY, decodeSession) ?? takeOverLegacySession();
  const songs = loadSongs(stored.songIds);
  const queue = queueFromSession(stored, (songId) => songs.has(songId));
  restoredPositionMs = restoredPosition(stored, queue);
  setSongs(songs);
  setPlayerState({
    queue,
    repeat: stored.repeat,
    shuffle: stored.shuffle,
    source: stored.source,
  });
  persist();
  native(Audio.setRepeatMode(stored.repeat));
  if (queue.entries.length === 0) return;
  function loadPaused() {
    // Something was played meanwhile.
    if (getPlayerState().queue !== queue) return;
    native(
      Audio.setQueue(tracksFor(queue.entries, songs), {
        play: false,
        positionMs: restoredPositionMs,
        startIndex: currentIndex(queue),
      }),
    );
  }
  Audio.getQueue().then(({ tracks }) => {
    const keys = tracks.map((track) => track.id);
    if (getPlayerState().queue === queue && holdsSession(keys, stored)) {
      adoptSession(stored, keys);
    } else {
      loadPaused();
    }
  }, loadPaused);
}
