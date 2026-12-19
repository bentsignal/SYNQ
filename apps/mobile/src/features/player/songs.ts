import type { SongListItem } from "@synq/db";
import { getSongItems } from "@synq/db";

import type { ArtworkSource } from "~/components/artwork-source";
import { catalogSong } from "~/features/apple-music/catalog-songs";
import { libraryDb } from "~/features/library/database";
import { queryClient } from "~/lib/query-client";
import { getPlayerState } from "./store";

/**
 * The queue's songs, by id. A library query, so `writeLibrary` refreshes
 * it: an edit shows in the player at once, and a deleted song leaves the
 * queue (`startup.ts`).
 */
export type PlayerSongs = ReadonlyMap<number, PlayerSong>;

/**
 * A library song, or an Apple Music catalog song played from search
 * without being saved (a negative id; `features/apple-music/catalog-songs.ts`),
 * whose cover is a web image.
 */
export interface PlayerSong extends Omit<SongListItem, "artwork"> {
  artwork: ArtworkSource | null;
}

/** For `useLibraryQuery`, which adds the "library" prefix. */
export const PLAYER_SONGS_KEY = ["player", "songs"] as const;
export const PLAYER_SONGS_QUERY = ["library", ...PLAYER_SONGS_KEY];

/** A song from the library (not a catalog song from search). */
export function isLibrarySong(
  song: PlayerSong,
): song is PlayerSong & SongListItem {
  return song.id > 0 && song.artwork?.kind !== "file";
}

function songMap(items: readonly PlayerSong[]) {
  return new Map(items.map((song) => [song.id, song] as const));
}

export function loadSongs(songIds: readonly number[]) {
  const library = songIds.filter((id) => id > 0);
  const catalog = songIds.flatMap((id) => {
    const song = id < 0 ? catalogSong(id) : undefined;
    return song === undefined ? [] : [song];
  });
  return songMap([...getSongItems(libraryDb(), library), ...catalog]);
}

/** The query's read: every song in the queue now. */
export function readPlayerSongs() {
  return loadSongs(getPlayerState().queue.entries.map((entry) => entry.songId));
}

export function cachedSongs() {
  return (
    queryClient.getQueryData<PlayerSongs>(PLAYER_SONGS_QUERY) ??
    new Map<number, PlayerSong>()
  );
}

let setting = false;

/** True while the player itself writes the query (so it ignores its own update). */
export function isSettingSongs() {
  return setting;
}

export function setSongs(songs: PlayerSongs) {
  setting = true;
  queryClient.setQueryData(PLAYER_SONGS_QUERY, songs);
  setting = false;
}

export function addSongs(songs: PlayerSongs) {
  setSongs(new Map([...cachedSongs(), ...songs]));
}

export function songTitle(songId: number) {
  return cachedSongs().get(songId)?.title;
}
