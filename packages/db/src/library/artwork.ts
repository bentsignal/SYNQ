/**
 * A cover is one JPEG, at most 1500 px, carrying a 200 px preview in its EXIF
 * header (the thumbnail cameras write), named after what it belongs to:
 * `Album Covers/{Artist} - {Album}.jpg` and so on (`organize.ts`;
 * docs/rewrite.md → On disk). Rows read the preview (`synq-cover://`, a native
 * image loader), as fast as a separate small file.
 *
 * Until `organizeLibraryFiles` moves it, a cover can still be 2.5.2's pair in
 * the entity's id folder (`albums/12/cover_full.jpg` and `cover_small.jpg`):
 * `artwork_path` is null then. The database records whether an entity has
 * artwork, where, and a version that changes whenever the file does, so
 * `expo-image` never shows a cached old cover.
 */
import { eq, inArray } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import type { LibraryTable, WriteOptions } from "./changes.ts";
import { albums, albumSongs, artists, playlists, songs } from "../schema.ts";
import { changesOf, nowFrom, written } from "./changes.ts";
import { LibraryError } from "./errors.ts";
import { encodedPath } from "./file-uri.ts";

export type ArtworkKind = "song" | "album" | "artist" | "playlist";
export type ArtworkSize = "full" | "small";

export interface ArtworkRef {
  kind: ArtworkKind;
  id: number;
  version: number;
  /**
   * The cover's file, relative to `Documents/`; null while it's still a
   * 2.5.2-style pair in the entity's id folder (`legacyArtworkPath`).
   */
  path: string | null;
}

/** The scheme of a cover's preview, read by SYNQ's native image loader. */
export const COVER_PREVIEW_SCHEME = "synq-cover";

const legacyFolders = {
  song: "library",
  album: "albums",
  artist: "artists",
  playlist: "playlists",
};

/**
 * The entity's id folder relative to `Documents/`, e.g. `albums/12`: where
 * 2.5.2 kept everything, and where imports and restores put new files until
 * `organizeLibraryFiles` names them.
 */
export function artworkDir(kind: ArtworkKind, id: number) {
  return `${legacyFolders[kind]}/${id}`;
}

/** A 2.5.2-style cover, e.g. `albums/12/cover_small.jpg`, relative to `Documents/`. */
export function legacyArtworkPath(
  ref: Pick<ArtworkRef, "kind" | "id">,
  size: ArtworkSize,
) {
  return `${artworkDir(ref.kind, ref.id)}/cover_${size}.jpg`;
}

/**
 * The file to read for a cover at `size`, relative to `Documents/`: its one
 * file, whatever the size (the preview is inside it), or the pair's.
 */
export function artworkPath(ref: ArtworkRef, size: ArtworkSize) {
  return ref.path ?? legacyArtworkPath(ref, size);
}

/**
 * A cache-busted URI for `expo-image`: `documentsUri` is `Paths.document.uri`
 * (with its trailing slash). A named cover's small size is its preview,
 * through the native loader (`synq-cover:///Album%20Covers/x.jpg`); its full
 * size is the file itself.
 */
export function artworkUri(
  documentsUri: string,
  ref: ArtworkRef,
  size: ArtworkSize,
) {
  const query = `?v=${ref.version}`;
  if (ref.path === null) {
    return `${documentsUri}${legacyArtworkPath(ref, size)}${query}`;
  }
  const encoded = encodedPath(ref.path);
  return size === "small"
    ? `${COVER_PREVIEW_SCHEME}:///${encoded}${query}`
    : `${documentsUri}${encoded}${query}`;
}

export function artworkRef(
  kind: ArtworkKind,
  id: number,
  version: number | null,
  path: string | null,
) {
  return version === null ? null : { kind, id, version, path };
}

const artworkTables = {
  song: songs,
  album: albums,
  artist: artists,
  playlist: playlists,
};

/**
 * Where an entity's cover is now, relative to `Documents/`: its file, or null
 * when it has none or it's still a 2.5.2-style pair (`legacyArtworkPath`).
 */
export function currentArtworkPath(
  db: LibraryDb,
  kind: ArtworkKind,
  id: number,
) {
  const table = artworkTables[kind];
  return (
    db
      .select({ path: table.artworkPath })
      .from(table)
      .where(eq(table.id, id))
      .get()?.path ?? null
  );
}

const artworkTableNames = {
  song: "songs",
  album: "albums",
  artist: "artists",
  playlist: "playlists",
} as const satisfies Record<ArtworkKind, LibraryTable>;

/**
 * Records where the cover an import just wrote is (`artworkTarget`); the
 * version `addSongs` gave it stays.
 */
export function setArtworkPath(
  db: LibraryDb,
  target: { kind: ArtworkKind; id: number; path: string },
) {
  const table = artworkTables[target.kind];
  db.update(table)
    .set({ artworkPath: target.path })
    .where(eq(table.id, target.id))
    .run();
  return written(null, [artworkTableNames[target.kind]]);
}

export interface SetArtworkResult {
  artwork: ArtworkRef | null;
  /** The entity's id folder, where a new cover can go until it's named. */
  dir: string;
}

/**
 * Records that an entity's cover was just written (`present: true`) at `path`
 * (null for a 2.5.2-style pair in its id folder), or removed. Call it after
 * the file is in place, then `organizeLibraryFiles` to name it. Album and song
 * artwork is embedded on export, so their songs become
 * `modified_since_export` (as in 2.5.2).
 */
export function setArtwork(
  db: LibraryDb,
  target: {
    kind: ArtworkKind;
    id: number;
    present: boolean;
    path?: string | null;
  },
  options?: WriteOptions,
) {
  const { kind, id, present } = target;
  const version = present ? nowFrom(options) : null;
  const path = present ? (target.path ?? null) : null;
  const changed = new Array<LibraryTable>();
  db.transaction((tx) => {
    let updated = 0;
    if (kind === "song") {
      updated = changesOf(
        tx
          .update(songs)
          .set({
            artworkVersion: version,
            artworkPath: path,
            modifiedSinceExport: true,
          })
          .where(eq(songs.id, id))
          .run(),
      );
      changed.push("songs");
    } else if (kind === "album") {
      updated = changesOf(
        tx
          .update(albums)
          .set({ artworkVersion: version, artworkPath: path })
          .where(eq(albums.id, id))
          .run(),
      );
      const albumSongIds = tx
        .select({ id: albumSongs.songId })
        .from(albumSongs)
        .where(eq(albumSongs.albumId, id));
      tx.update(songs)
        .set({ modifiedSinceExport: true })
        .where(inArray(songs.id, albumSongIds))
        .run();
      changed.push("albums", "songs");
    } else if (kind === "artist") {
      updated = changesOf(
        tx
          .update(artists)
          .set({ artworkVersion: version, artworkPath: path })
          .where(eq(artists.id, id))
          .run(),
      );
      changed.push("artists");
    } else {
      updated = changesOf(
        tx
          .update(playlists)
          .set({
            artworkVersion: version,
            artworkPath: path,
            updatedAt: nowFrom(options),
          })
          .where(eq(playlists.id, id))
          .run(),
      );
      changed.push("playlists");
    }
    if (updated === 0) throw new LibraryError("not-found", `No ${kind} ${id}`);
  });
  return written(
    {
      artwork: artworkRef(kind, id, version, path),
      dir: artworkDir(kind, id),
    },
    changed,
  );
}
