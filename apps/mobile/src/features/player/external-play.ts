import * as Audio from "@synq/audio";

import { resyncNative } from "./native-queue";
import { persist } from "./persistence";
import { recordPlay } from "./record-play";
import { decodeExternalPlay, queueFromSession, withEntryKeys } from "./session";
import { loadSongs, setSongs } from "./songs";
import { setPlayerState } from "./store";

/**
 * Takes over a queue Siri started natively (`modules/synq-siri`), which can
 * happen before JavaScript runs (iOS launched the app in the background) or
 * while it does (the `external` event). Native is already playing it, with
 * entry keys of its own, so the queue keeps them; giving native the queue
 * again then changes nothing audible but adds what only JavaScript knows (the
 * equalizers). Returns whether there was one.
 */
export function adoptExternalPlay() {
  const raw = Audio.takeExternalPlay();
  const handoff = raw === null ? null : decodeExternalPlay(raw);
  if (handoff === null) return false;
  const { chosenSongId, keys, resumed, session } = handoff;
  const songs = loadSongs(session.songIds);
  const queue = withEntryKeys(
    queueFromSession(session, (songId) => songs.has(songId)),
    keys,
  );
  setSongs(songs);
  setPlayerState({
    queue,
    repeat: session.repeat,
    shuffle: session.shuffle,
    source: session.source,
  });
  resyncNative();
  persist();
  if (!resumed && session.source !== null) {
    recordPlay(session.source, chosenSongId);
  }
  return true;
}
