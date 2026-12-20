/**
 * Loads songs with their artists, albums, and resolved artwork in three
 * queries (songs, artist credits, album credits) instead of one per song,
 * the N+1 pattern 2.5.2's models used.
 */
import type { SQL } from "drizzle-orm";
import { asc, eq, inArray } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import type { Song } from "../schema.ts";
import type { ArtworkRef } from "./artwork.ts";
import { albums, albumSongs, artists, songArtists, songs } from "../schema.ts";
import { artworkRef } from "./artwork.ts";

export interface ArtistCredit {
  id: number;
  name: string;
}

export interface AlbumCredit {
  id: number;
  name: string;
  track: number | null;
  artworkVersion: number | null;
  artworkPath: string | null;
}

export interface SongListItem {
  id: number;
  title: string;
  filePath: string | null;
  mimeType: string | null;
  durationMs: number;
  addedAt: number;
  modifiedSinceExport: boolean;
  /** Credit order. */
  artists: ArtistCredit[];
  /** The song's album, if it has one: a list of at most one. */
  albums: AlbumCredit[];
  /** What it shows: see `resolveSongArtwork`. Null is the placeholder. */
  artwork: ArtworkRef | null;
  /** Its own artwork, shown or not. */
  ownArtwork: ArtworkRef | null;
  /** Whether its album's cover comes before its own artwork. */
  useAlbumArtwork: boolean;
  /** When it was pinned to the Library tab; null when it isn't. */
  pinnedAt: number | null;
}

/**
 * Songs matching `where` (a condition on `songs`), in id order. Passing the
 * condition (not an id list) keeps the credit queries to one statement
 * however large the library is.
 */
export function loadSongItems(db: LibraryDb, where?: SQL) {
  const rows = db
    .select()
    .from(songs)
    .where(where)
    .orderBy(asc(songs.id))
    .all();
  if (rows.length === 0) return [];
  const scope = where
    ? inArray(
        songArtists.songId,
        db.select({ id: songs.id }).from(songs).where(where),
      )
    : undefined;
  const albumScope = where
    ? inArray(
        albumSongs.songId,
        db.select({ id: songs.id }).from(songs).where(where),
      )
    : undefined;

  const artistRows = db
    .select({ songId: songArtists.songId, id: artists.id, name: artists.name })
    .from(songArtists)
    .innerJoin(artists, eq(artists.id, songArtists.artistId))
    .where(scope)
    .orderBy(asc(songArtists.songId), asc(songArtists.position))
    .all();
  const albumRows = db
    .select({
      songId: albumSongs.songId,
      id: albums.id,
      name: albums.name,
      track: albumSongs.track,
      artworkVersion: albums.artworkVersion,
      artworkPath: albums.artworkPath,
    })
    .from(albumSongs)
    .innerJoin(albums, eq(albums.id, albumSongs.albumId))
    .where(albumScope)
    .orderBy(asc(albumSongs.songId), asc(albumSongs.position))
    .all();

  const artistsBySong = group(artistRows, ({ songId, ...credit }) => [
    songId,
    credit,
  ]);
  const albumsBySong = group(albumRows, ({ songId, ...credit }) => [
    songId,
    credit,
  ]);
  return rows.map((row) =>
    toSongItem(
      row,
      artistsBySong.get(row.id) ?? [],
      albumsBySong.get(row.id) ?? [],
    ),
  );
}

export function toSongItem(
  row: Song,
  artistCredits: ArtistCredit[],
  albumCredits: AlbumCredit[],
) {
  return {
    id: row.id,
    title: row.title,
    filePath: row.filePath,
    mimeType: row.mimeType,
    durationMs: row.durationMs,
    addedAt: row.addedAt,
    modifiedSinceExport: row.modifiedSinceExport,
    artists: artistCredits,
    albums: albumCredits,
    artwork: resolveSongArtwork(row, albumCredits),
    ownArtwork: artworkRef("song", row.id, row.artworkVersion, row.artworkPath),
    useAlbumArtwork: row.useAlbumArtwork,
    pinnedAt: row.pinnedAt,
  };
}

/**
 * The album whose cover a song uses: the first (by album order) with one, else
 * its primary album, which is the one to give a cover. Undefined with no albums.
 */
export function coverAlbum<Album extends { artworkVersion: number | null }>(
  albumCredits: readonly Album[],
) {
  return (
    albumCredits.find((credit) => credit.artworkVersion !== null) ??
    albumCredits[0]
  );
}

/**
 * 2.5.2's precedence, the first of the song's albums that has artwork, else the
 * song's own, unless it's been told to use only its own.
 */
export function resolveSongArtwork(
  song: Pick<Song, "id" | "artworkVersion" | "artworkPath" | "useAlbumArtwork">,
  albumCredits: readonly AlbumCredit[],
) {
  const own = artworkRef(
    "song",
    song.id,
    song.artworkVersion,
    song.artworkPath,
  );
  if (!song.useAlbumArtwork) return own;
  const album = coverAlbum(albumCredits);
  if (album === undefined) return own;
  return (
    artworkRef("album", album.id, album.artworkVersion, album.artworkPath) ??
    own
  );
}

function group<R, V>(rows: readonly R[], split: (row: R) => [number, V]) {
  const result = new Map<number, V[]>();
  for (const row of rows) {
    const [key, value] = split(row);
    const list = result.get(key);
    if (list) list.push(value);
    else result.set(key, [value]);
  }
  return result;
}

/** Search fields for a song: title, artist names, album names. */
export function songSearchFields(song: SongListItem) {
  return [
    song.title,
    ...song.artists.map((a) => a.name),
    ...song.albums.map((a) => a.name),
  ];
}
