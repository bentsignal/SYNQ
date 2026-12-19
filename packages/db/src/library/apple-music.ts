/**
 * Apple Music songs in the library (docs/rewrite.md → Sources): rows with an
 * `apple_music_id` and, unless the same song is also a file, no file. They
 * join artists and albums by name like an imported file does.
 */
import { and, eq, inArray, isNotNull, isNull, min } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import type { LibraryTable } from "./changes.ts";
import type { AddSongsOptions, SongTags } from "./song-writes.ts";
import { albums, albumSongs, artists, songArtists, songs } from "../schema.ts";
import { artworkDir } from "./artwork.ts";
import { nowFrom, written } from "./changes.ts";
import { EntityResolver } from "./find-or-create.ts";
import { insertSong } from "./song-writes.ts";

export interface AppleMusicSongInput extends SongTags {
  appleMusicId: string;
  /** When it was added to the Apple Music library; now when left out. */
  addedAt?: number | null;
}

export interface AddedAppleMusicSong {
  appleMusicId: string;
  id: number;
  /**
   * How it got its row: `new` was inserted, `file` is a song already in the
   * library as a file that now has its Apple Music id too, `existing` was
   * already there.
   */
  outcome: "new" | "file" | "existing";
  /** The album whose cover the app writes (from Apple Music's artwork), if any. */
  artworkTarget: { kind: "album" | "song"; id: number; dir: string } | null;
}

/** A file song lasting within this much of an Apple Music song can be the same song. */
const SAME_LENGTH_MS = 2000;

function matchKey(title: string, artist: string, album: string) {
  return [title, artist, album]
    .map((part) => part.trim().replace(/\s+/g, " ").toLowerCase())
    .join("\u0000");
}

/** File songs without an Apple Music id, by title, first artist, and album. */
function fileSongsByKey(db: LibraryDb) {
  const rows = db
    .select({
      id: songs.id,
      title: songs.title,
      durationMs: songs.durationMs,
      artist: artists.name,
      album: albums.name,
    })
    .from(songs)
    .leftJoin(
      songArtists,
      and(eq(songArtists.songId, songs.id), eq(songArtists.position, 0)),
    )
    .leftJoin(artists, eq(artists.id, songArtists.artistId))
    .leftJoin(albumSongs, eq(albumSongs.songId, songs.id))
    .leftJoin(albums, eq(albums.id, albumSongs.albumId))
    .where(and(isNull(songs.appleMusicId), isNotNull(songs.filePath)))
    .all();
  const byKey = new Map<string, { id: number; durationMs: number }[]>();
  for (const row of rows) {
    const key = matchKey(row.title, row.artist ?? "", row.album ?? "");
    const list = byKey.get(key) ?? [];
    list.push({ id: row.id, durationMs: row.durationMs });
    byKey.set(key, list);
  }
  return byKey;
}

function firstArtist(input: SongTags) {
  if (typeof input.artists === "string") return input.artists;
  return input.artists?.[0] ?? "";
}

/** Song ids by Apple Music id, for the ids already in the library. */
export function songIdsForAppleMusic(
  db: LibraryDb,
  appleMusicIds: readonly string[],
) {
  const found = new Map<string, number>();
  for (let start = 0; start < appleMusicIds.length; start += 500) {
    const chunk = appleMusicIds.slice(start, start + 500);
    const rows = db
      .select({ id: songs.id, appleMusicId: songs.appleMusicId })
      .from(songs)
      .where(inArray(songs.appleMusicId, chunk))
      .all();
    for (const row of rows) {
      if (row.appleMusicId !== null) found.set(row.appleMusicId, row.id);
    }
  }
  return found;
}

/** Every Apple Music id in the library. */
export function listAppleMusicIds(db: LibraryDb) {
  return new Set(
    db
      .select({ appleMusicId: songs.appleMusicId })
      .from(songs)
      .where(isNotNull(songs.appleMusicId))
      .all()
      .flatMap((row) => (row.appleMusicId === null ? [] : [row.appleMusicId])),
  );
}

/**
 * Albums with Apple Music songs and no cover (its download failed, or
 * couldn't run yet), each with one of its songs' Apple Music ids, whose
 * artwork the app can write for it.
 */
export function appleMusicAlbumsWithoutCovers(db: LibraryDb) {
  return db
    .select({ albumId: albums.id, appleMusicId: min(songs.appleMusicId) })
    .from(albums)
    .innerJoin(albumSongs, eq(albumSongs.albumId, albums.id))
    .innerJoin(songs, eq(songs.id, albumSongs.songId))
    .where(and(isNull(albums.artworkVersion), isNotNull(songs.appleMusicId)))
    .groupBy(albums.id)
    .all()
    .flatMap(({ albumId, appleMusicId }) =>
      appleMusicId === null
        ? []
        : [
            {
              appleMusicId,
              target: {
                dir: artworkDir("album", albumId),
                id: albumId,
                kind: "album" as const,
              },
            },
          ],
    );
}

/**
 * Adds Apple Music songs to the library (one transaction). A song already
 * there is left alone; one that matches a file song (title, first artist,
 * album, and length within 2 s) gives that row its Apple Music id; the rest
 * are new rows without a file, on their albums like an imported file. Each
 * new album's cover is the app's to write (`artworkTarget`).
 */
export function addAppleMusicSongs(
  db: LibraryDb,
  inputs: readonly AppleMusicSongInput[],
  options?: AddSongsOptions,
) {
  const now = nowFrom(options);
  const changed = new Set<LibraryTable>(["songs"]);
  const openAlbums = options?.openAlbums ?? new Set<number>();
  const existing = songIdsForAppleMusic(
    db,
    inputs.map((input) => input.appleMusicId),
  );
  const files = fileSongsByKey(db);
  const added = db.transaction((tx): AddedAppleMusicSong[] => {
    const context = { tx, resolver: new EntityResolver(tx, now), changed, now };
    const result = inputs.map((input, index): AddedAppleMusicSong => {
      const { appleMusicId } = input;
      const id = existing.get(appleMusicId);
      if (id !== undefined) {
        return { appleMusicId, id, outcome: "existing", artworkTarget: null };
      }
      const key = matchKey(input.title, firstArtist(input), input.album ?? "");
      const candidates = files.get(key) ?? [];
      const file = candidates.find(
        (song) =>
          Math.abs(song.durationMs - input.durationMs) <= SAME_LENGTH_MS,
      );
      if (file !== undefined) {
        candidates.splice(candidates.indexOf(file), 1);
        tx.update(songs)
          .set({ appleMusicId })
          .where(eq(songs.id, file.id))
          .run();
        existing.set(appleMusicId, file.id);
        return {
          appleMusicId,
          id: file.id,
          outcome: "file",
          artworkTarget: null,
        };
      }
      const song = insertSong(
        context,
        { ...input, hasArtwork: true },
        { appleMusicId },
        { addedAt: input.addedAt ?? now + index, openAlbums },
      );
      existing.set(appleMusicId, song.id);
      return {
        appleMusicId,
        id: song.id,
        outcome: "new",
        artworkTarget: song.artworkTarget,
      };
    });
    if (context.resolver.createdArtists) changed.add("artists");
    if (context.resolver.createdAlbums) changed.add("albums");
    return result;
  });
  return written(added, changed);
}
