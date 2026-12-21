import { AppState } from "react-native";
import { hashKey } from "@tanstack/react-query";

import type { PlaybackState } from "@synq/audio";
import * as Audio from "@synq/audio";

import type { PlayerSongs } from "./songs";
import { onLibraryErased } from "~/features/backup/backup";
import { transitionsFor } from "~/features/crossfade/settings";
import { getCrossfade, subscribeCrossfade } from "~/features/crossfade/store";
import {
  subscribeEqualizerPreview,
  watchEqualizerChoices,
} from "~/features/equalizer/choices";
import { subscribeGlobalEqualizer } from "~/features/equalizer/global";
import { queryClient } from "~/lib/query-client";
import {
  prefetchAroundCurrent,
  releasePrefetchedArtwork,
} from "./artwork-prefetch";
import { watchCarPlay } from "./car-play";
import { clearQueue, forgetSongs } from "./commands";
import { reportPlaybackError } from "./errors";
import { adoptExternalPlay } from "./external-play";
import { pushedTrack, pushEqualizers, resyncNative } from "./native-queue";
import {
  noteNativeState,
  persist,
  restoreSession,
  saveFromNative,
} from "./persistence";
import { playsBackground } from "./record-play";
import { isSettingSongs, PLAYER_SONGS_QUERY } from "./songs";
import {
  getPlayerState,
  onFirstUse,
  setPlayerState,
  subscribePlayer,
} from "./store";
import { sameTrack, trackFor } from "./tracks";

/** While playing, the position is also saved this often. */
const SAVE_EVERY_MS = 15_000;

/**
 * Native's state: what's playing (by entry key) and the status. Every one
 * is a moment worth saving (pause, track change).
 */
function onNativeState(native: PlaybackState) {
  noteNativeState(native);
  const { queue } = getPlayerState();
  const key = native.trackId;
  const known = queue.entries.some((entry) => entry.key === key);
  setPlayerState({
    queue:
      known && key !== null && key !== queue.currentKey
        ? { ...queue, currentKey: key }
        : queue,
    // Native's, which CarPlay can change too.
    repeat: native.repeatMode,
    status: native.status,
  });
  persist();
}

/** Native's state now, for a queue it started (its events went before). */
function syncNativeState() {
  void Audio.getState()
    .then(onNativeState)
    .catch(() => undefined);
}

/**
 * The library changed (any `writeLibrary`): deleted songs leave the queue,
 * and new titles or covers go to native for the lock screen.
 */
function onSongsRefreshed(songs: PlayerSongs) {
  const { queue } = getPlayerState();
  const missing = queue.entries
    .map((entry) => entry.songId)
    .filter((songId) => !songs.has(songId));
  if (missing.length > 0) forgetSongs(missing);
  const changed = getPlayerState().queue.entries.some((entry) => {
    const song = songs.get(entry.songId);
    const before = pushedTrack(entry.key);
    return (
      song !== undefined &&
      before !== undefined &&
      !sameTrack(before, trackFor(entry, song))
    );
  });
  if (changed) resyncNative();
}

// Set by every push; startPlayer pushes first.
let pushedShuffle = false;

/** Crossfade or gapless, as set in Settings (and shuffle). */
function pushTransitions() {
  pushedShuffle = getPlayerState().shuffle;
  void Audio.setTransitions(
    transitionsFor(getCrossfade(), pushedShuffle),
  ).catch(() => undefined);
}

function onPlayerChange() {
  if (getPlayerState().shuffle !== pushedShuffle) pushTransitions();
}

function onRefetched(songs: unknown) {
  if (songs instanceof Map) onSongsRefreshed(songs);
}

function watchLibrary() {
  const playerSongs = hashKey(PLAYER_SONGS_QUERY);
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (event.query.queryHash !== playerSongs) return;
    prefetchAroundCurrent();
    if (!isSettingSongs()) onRefetched(event.query.state.data);
  });
}

/**
 * Restores the last session (paused where it was) and starts listening to native and the app's life cycle. Runs once, on the
 * player's first use (the mini player mounting, or a play action), which
 * is always after the library is open.
 */
function startPlayer() {
  Audio.addListener("state", onNativeState);
  Audio.addListener("error", reportPlaybackError);
  pushTransitions();
  subscribeCrossfade(pushTransitions);
  subscribePlayer(onPlayerChange);
  // Siri may have started something before JavaScript ran.
  if (adoptExternalPlay()) syncNativeState();
  else restoreSession();
  Audio.addListener("external", () => {
    if (adoptExternalPlay()) syncNativeState();
  });
  watchLibrary();
  watchCarPlay();
  // Restoring only adds to the library, so the queue plays on through it.
  onLibraryErased(clearQueue);
  subscribePlayer(prefetchAroundCurrent);
  watchEqualizerChoices(pushEqualizers);
  subscribeGlobalEqualizer(pushEqualizers);
  subscribeEqualizerPreview(pushEqualizers);
  AppState.addEventListener("change", (next) => {
    if (next === "active") prefetchAroundCurrent();
    else saveFromNative();
    if (next === "background") {
      playsBackground();
      releasePrefetchedArtwork();
    }
  });
  setInterval(() => {
    if (getPlayerState().status === "playing") saveFromNative();
  }, SAVE_EVERY_MS);
}

onFirstUse(startPlayer);
