import { songIdsForAppleMusic } from "@synq/db";

import type { AppleMusicSong } from "./native";
import type { PlayerSong } from "~/features/player/songs";
import { libraryDb } from "~/features/library/database";

/**
 * Apple Music catalog songs played from search without being saved. The
 * queue holds song ids, so each gets a negative id for the session; the
 * player reads it from here instead of the library. Saving one makes it a
 * library song (`sync.ts`), and the next time it's played it's that.
 */
const songs = new Map<number, PlayerSong>();
const sources = new Map<number, AppleMusicSong>();
const idsByAppleMusicId = new Map<string, number>();
/** Every Apple Music song played from search, library songs included. */
const playedIds = new Map<string, number>();
let lastId = 0;

function playerSong(id: number, song: AppleMusicSong) {
  return {
    addedAt: Date.now(),
    albums:
      song.album === null
        ? []
        : [
            {
              artworkVersion: null,
              id: -1,
              name: song.album,
              track: song.trackNumber,
            },
          ],
    appleMusicId: song.id,
    artists: [{ id: -1, name: song.artist }],
    artwork:
      song.artworkUrl === null
        ? null
        : { id: song.id, kind: "file", uri: song.artworkUrl },
    durationMs: song.durationMs,
    filePath: null,
    id,
    mimeType: null,
    modifiedSinceExport: false,
    ownArtwork: null,
    pinnedAt: null,
    title: song.title,
    useAlbumArtwork: true,
  } satisfies PlayerSong;
}

/** Whether a player song is a catalog song from here (not in the library). */
export function isCatalogSongId(id: number) {
  return id < 0;
}

export function catalogSong(id: number) {
  return songs.get(id);
}

/** The player's id for an Apple Music song played from here, if any. */
export function knownPlayerId(appleMusicId: string) {
  return playedIds.get(appleMusicId);
}

/** The Apple Music song behind a catalog song's id, to save it. */
export function catalogSource(id: number) {
  return sources.get(id);
}

/**
 * The player's ids for Apple Music songs: a library song's own id when it's
 * in the library, else a catalog song's from here.
 */
export function playerIdsFor(appleMusicSongs: readonly AppleMusicSong[]) {
  const inLibrary = songIdsForAppleMusic(
    libraryDb(),
    appleMusicSongs.map((song) => song.id),
  );
  return appleMusicSongs.map((song) => {
    const libraryId = inLibrary.get(song.id);
    if (libraryId !== undefined) {
      playedIds.set(song.id, libraryId);
      return libraryId;
    }
    let id = idsByAppleMusicId.get(song.id);
    if (id === undefined) {
      lastId -= 1;
      id = lastId;
      idsByAppleMusicId.set(song.id, id);
    }
    playedIds.set(song.id, id);
    songs.set(id, playerSong(id, song));
    sources.set(id, song);
    return id;
  });
}
