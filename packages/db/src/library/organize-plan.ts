/**
 * What `organizeLibraryFiles` will move: every file not yet named for what it
 * holds (`file-names.ts`), read from the library and its folders.
 */
import { and, asc, count, eq, isNotNull, notLike } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import type { FileMoveColumn, FileMoveKind, FileMoveTable } from "../schema.ts";
import type { ArtworkKind } from "./artwork.ts";
import type { ListFolder } from "./file-names.ts";
import {
  albumArtists,
  albums,
  artists,
  playlists,
  songArtists,
  songs,
} from "../schema.ts";
import { artworkDir } from "./artwork.ts";
import {
  albumStem,
  artistStem,
  FolderNames,
  isNamed,
  lastSegment,
  LIBRARY_FOLDERS,
  playlistStem,
  songStem,
  splitName,
} from "./file-names.ts";

export interface PlannedMove {
  table: FileMoveTable;
  rowId: number;
  column: FileMoveColumn;
  kind: FileMoveKind;
  from: string;
  to: string;
}

/** Names by owner id, in credit order. */
function creditNames(rows: readonly { ownerId: number; name: string }[]) {
  const byOwner = new Map<number, string[]>();
  for (const { ownerId, name } of rows) {
    const list = byOwner.get(ownerId);
    if (list) list.push(name);
    else byOwner.set(ownerId, [name]);
  }
  return byOwner;
}

function coverRows(
  db: LibraryDb,
  table: typeof albums | typeof artists | typeof playlists,
) {
  return db
    .select({
      id: table.id,
      name: table.name,
      artworkVersion: table.artworkVersion,
      artworkPath: table.artworkPath,
    })
    .from(table)
    .orderBy(asc(table.id))
    .all();
}

/** Every row that can have a file, oldest first, with its credits' names. */
function readLibrary(db: LibraryDb) {
  return {
    songs: db
      .select({
        id: songs.id,
        title: songs.title,
        filePath: songs.filePath,
        artworkVersion: songs.artworkVersion,
        artworkPath: songs.artworkPath,
      })
      .from(songs)
      .orderBy(asc(songs.id))
      .all(),
    songCredits: creditNames(
      db
        .select({ ownerId: songArtists.songId, name: artists.name })
        .from(songArtists)
        .innerJoin(artists, eq(artists.id, songArtists.artistId))
        .orderBy(asc(songArtists.songId), asc(songArtists.position))
        .all(),
    ),
    albums: coverRows(db, albums),
    albumCredits: creditNames(
      db
        .select({ ownerId: albumArtists.albumId, name: artists.name })
        .from(albumArtists)
        .innerJoin(artists, eq(artists.id, albumArtists.artistId))
        .orderBy(asc(albumArtists.albumId), asc(albumArtists.position))
        .all(),
    ),
    artists: coverRows(db, artists),
    playlists: coverRows(db, playlists),
  };
}

interface CoverRow {
  id: number;
  artworkVersion: number | null;
  artworkPath: string | null;
}

const tableOf = {
  song: "songs",
  album: "albums",
  artist: "artists",
  playlist: "playlists",
} as const satisfies Record<ArtworkKind, FileMoveTable>;

/** Collects the moves, handing out names as it goes. */
class MovePlanner {
  readonly planned = new Array<PlannedMove>();
  readonly #names: FolderNames;
  readonly #uses = new Map<string, number>();

  /** `paths`: every file the library points at, which keep their names. */
  constructor(list: ListFolder, paths: Iterable<string | null>) {
    this.#names = new FolderNames(list);
    for (const path of paths) {
      if (path === null) continue;
      this.#names.reserve(path);
      this.#uses.set(path, (this.#uses.get(path) ?? 0) + 1);
    }
  }

  /**
   * A file more than one row points at stays where it is: moving it would
   * leave the others pointing at nothing.
   */
  #shared(path: string) {
    return (this.#uses.get(path) ?? 0) > 1;
  }

  song(row: { id: number; filePath: string | null }, stem: string) {
    if (row.filePath === null || this.#shared(row.filePath)) return;
    const folder = LIBRARY_FOLDERS.songs;
    const { extension } = splitName(lastSegment(row.filePath));
    if (isNamed(row.filePath, folder, stem, extension)) return;
    this.planned.push({
      column: "file_path",
      from: row.filePath,
      kind: "move",
      rowId: row.id,
      table: "songs",
      to: this.#names.pick(folder, stem, extension, row.filePath),
    });
  }

  cover(kind: ArtworkKind, row: CoverRow, stem: string) {
    if (row.artworkVersion === null) return;
    const folder = LIBRARY_FOLDERS[kind];
    const base = {
      column: "artwork_path",
      rowId: row.id,
      table: tableOf[kind],
    } as const;
    const path = row.artworkPath;
    if (path === null) {
      this.planned.push({
        ...base,
        from: artworkDir(kind, row.id),
        kind: "cover",
        to: this.#names.pick(folder, stem, ".jpg", null),
      });
      return;
    }
    const extension = splitName(lastSegment(path)).extension || ".jpg";
    if (this.#shared(path) || isNamed(path, folder, stem, extension)) return;
    this.planned.push({
      ...base,
      from: path,
      kind: "move",
      to: this.#names.pick(folder, stem, extension, path),
    });
  }
}

/**
 * Every move that would name the library's files, oldest rows first (so they
 * get the plain names). Reads the library and the target folders; changes
 * nothing.
 */
export function planLibraryFiles(db: LibraryDb, files: { list: ListFolder }) {
  const library = readLibrary(db);
  const planner = new MovePlanner(
    (folder) => files.list(folder),
    [
      ...library.songs.flatMap((row) => [row.filePath, row.artworkPath]),
      ...[...library.albums, ...library.artists, ...library.playlists].map(
        (row) => row.artworkPath,
      ),
    ],
  );
  for (const row of library.songs) {
    const credits = library.songCredits.get(row.id) ?? [];
    const stem = songStem(row.title, credits, row.filePath);
    planner.song(row, stem);
    planner.cover("song", row, stem);
  }
  for (const row of library.albums) {
    const credits = library.albumCredits.get(row.id) ?? [];
    planner.cover("album", row, albumStem(row.name, credits));
  }
  for (const row of library.artists) {
    planner.cover("artist", row, artistStem(row.name));
  }
  for (const row of library.playlists) {
    planner.cover("playlist", row, playlistStem(row.name));
  }
  return planner.planned;
}

/**
 * How many songs' files are still outside `Songs/` (2.5.2's id folders, an
 * import or restore the app didn't live to name, or a file that's gone).
 * Quick: the launch asks.
 */
export function countUnorganizedSongs(db: LibraryDb) {
  const folder = `${LIBRARY_FOLDERS.songs}/%`;
  return (
    db
      .select({ n: count() })
      .from(songs)
      .where(and(isNotNull(songs.filePath), notLike(songs.filePath, folder)))
      .get()?.n ?? 0
  );
}
