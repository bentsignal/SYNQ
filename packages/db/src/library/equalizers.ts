/**
 * Songs' and albums' equalizer choices (docs/rewrite.md → Equalizer). A song
 * follows its album unless told otherwise, and an album follows the global
 * equalizer, which is a preference rather than a row. Resolving what plays
 * is the app's (it holds the global one); this stores the choices.
 */
import { eq } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import type {
  AlbumEqualizerMode,
  EqualizerCurve,
  SongEqualizerMode,
} from "../schema.ts";
import { written } from "./changes.ts";
import {
  albumEqualizerModes,
  albumEqualizers,
  albums,
  songEqualizerModes,
  songEqualizers,
  songs,
} from "../schema.ts";

export type { AlbumEqualizerMode, EqualizerCurve, SongEqualizerMode };
export { albumEqualizerModes, songEqualizerModes };

/** The number of bands in a curve. */
export const EQUALIZER_BAND_COUNT = 10;
/** How far a band or the preamp goes either way, in decibels. */
export const EQUALIZER_LIMIT_DB = 12;

export interface SongEqualizer {
  mode: SongEqualizerMode;
  /** Its own curve, kept while another mode is on; null until it has one. */
  curve: EqualizerCurve | null;
}

export interface AlbumEqualizer {
  mode: AlbumEqualizerMode;
  curve: EqualizerCurve | null;
}

export const DEFAULT_SONG_EQUALIZER = {
  curve: null,
  mode: "album",
} satisfies SongEqualizer;
export const DEFAULT_ALBUM_EQUALIZER = {
  curve: null,
  mode: "global",
} satisfies AlbumEqualizer;

function decibels(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(EQUALIZER_LIMIT_DB, Math.max(-EQUALIZER_LIMIT_DB, value));
}

/**
 * A curve from stored JSON, repaired: values clamped to ±12 dB, missing
 * bands flat, extra ones dropped. Null when it isn't a curve at all.
 */
export function equalizerCurveFrom(value: unknown) {
  if (typeof value !== "object" || value === null) return null;
  const gainsDb = bandsFrom(Reflect.get(value, "gainsDb"));
  if (gainsDb === null) return null;
  return {
    gainsDb,
    preampDb: decibels(Reflect.get(value, "preampDb")),
  } satisfies EqualizerCurve;
}

function bandsFrom(gains: unknown) {
  if (!Array.isArray(gains)) return null;
  return Array.from({ length: EQUALIZER_BAND_COUNT }, (_, band) =>
    decibels(gains[band]),
  );
}

function isSongMode(value: unknown): value is SongEqualizerMode {
  return songEqualizerModes.some((mode) => mode === value);
}

function isAlbumMode(value: unknown): value is AlbumEqualizerMode {
  return albumEqualizerModes.some((mode) => mode === value);
}

function songSetting(row: { mode: unknown; curve: unknown }) {
  return {
    curve: equalizerCurveFrom(row.curve),
    mode: isSongMode(row.mode) ? row.mode : "album",
  } satisfies SongEqualizer;
}

function albumSetting(row: { mode: unknown; curve: unknown }) {
  return {
    curve: equalizerCurveFrom(row.curve),
    mode: isAlbumMode(row.mode) ? row.mode : "global",
  } satisfies AlbumEqualizer;
}

/** Every song's and album's choice that isn't the default. */
export function listEqualizers(db: LibraryDb) {
  return {
    albums: db
      .select()
      .from(albumEqualizers)
      .all()
      .map((row) => ({ albumId: row.albumId, ...albumSetting(row) })),
    songs: db
      .select()
      .from(songEqualizers)
      .all()
      .map((row) => ({ songId: row.songId, ...songSetting(row) })),
  };
}

export type EqualizerList = ReturnType<typeof listEqualizers>;

export function getSongEqualizer(db: LibraryDb, songId: number) {
  const row = db
    .select()
    .from(songEqualizers)
    .where(eq(songEqualizers.songId, songId))
    .get();
  return row === undefined ? DEFAULT_SONG_EQUALIZER : songSetting(row);
}

export function getAlbumEqualizer(db: LibraryDb, albumId: number) {
  const row = db
    .select()
    .from(albumEqualizers)
    .where(eq(albumEqualizers.albumId, albumId))
    .get();
  return row === undefined ? DEFAULT_ALBUM_EQUALIZER : albumSetting(row);
}

function storedCurve(curve: EqualizerCurve | null) {
  return curve === null ? null : equalizerCurveFrom(curve);
}

/**
 * Sets a song's choice. The default with no curve of its own leaves no row.
 * A song that has gone is skipped.
 */
export function setSongEqualizer(
  db: LibraryDb,
  songId: number,
  setting: SongEqualizer,
) {
  const curve = storedCurve(setting.curve);
  if (setting.mode === "album" && curve === null) {
    db.delete(songEqualizers).where(eq(songEqualizers.songId, songId)).run();
    return written(undefined, ["song_equalizers"]);
  }
  const exists = db
    .select({ id: songs.id })
    .from(songs)
    .where(eq(songs.id, songId))
    .get();
  if (exists === undefined) return written(undefined, []);
  db.insert(songEqualizers)
    .values({ curve, mode: setting.mode, songId })
    .onConflictDoUpdate({
      set: { curve, mode: setting.mode },
      target: songEqualizers.songId,
    })
    .run();
  return written(undefined, ["song_equalizers"]);
}

/** Sets an album's choice, as `setSongEqualizer` does a song's. */
export function setAlbumEqualizer(
  db: LibraryDb,
  albumId: number,
  setting: AlbumEqualizer,
) {
  const curve = storedCurve(setting.curve);
  if (setting.mode === "global" && curve === null) {
    db.delete(albumEqualizers)
      .where(eq(albumEqualizers.albumId, albumId))
      .run();
    return written(undefined, ["album_equalizers"]);
  }
  const exists = db
    .select({ id: albums.id })
    .from(albums)
    .where(eq(albums.id, albumId))
    .get();
  if (exists === undefined) return written(undefined, []);
  db.insert(albumEqualizers)
    .values({ albumId, curve, mode: setting.mode })
    .onConflictDoUpdate({
      set: { curve, mode: setting.mode },
      target: albumEqualizers.albumId,
    })
    .run();
  return written(undefined, ["album_equalizers"]);
}
