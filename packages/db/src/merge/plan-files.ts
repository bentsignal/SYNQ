/**
 * The ids and files a merge plan takes up, and never one that's in use. A
 * backup's files land in their rows' id folders, as an import's do, and
 * `organizeLibraryFiles` names them after the merge.
 */
import type { ArtworkKind } from "../library/artwork.ts";
import type { PathIndex } from "./file-index.ts";
import { artworkDir, legacyArtworkPath } from "../library/artwork.ts";
import { LIBRARY_FOLDERS } from "../library/file-names.ts";
import { libraryPath } from "./match-songs.ts";

export interface MergeFileMove {
  from: string;
  to: string;
}

export interface MergeIds {
  songs: number;
  artists: number;
  albums: number;
  playlists: number;
}

interface WithCovers {
  id: number;
  artworkVersion: number | null;
  artworkPath: string | null;
}

/** A row's cover columns, as a merge gives it its files. */
export interface MergeCover {
  artworkVersion: number | null;
  artworkPath: string | null;
}

const COVER_SIZES = ["full", "small"] as const;

/** A named cover's file in an id folder, until it's named again. */
const COVER_FILE = "cover.jpg";

const legacyFolders = {
  song: "library",
  album: "albums",
  artist: "artists",
  playlist: "playlists",
} as const satisfies Record<ArtworkKind, string>;

/** A backup row's cover file, if its path is one SYNQ writes. */
export function coverFilePath(kind: ArtworkKind, row: WithCovers) {
  return libraryPath(
    row.artworkPath,
    LIBRARY_FOLDERS[kind],
    legacyFolders[kind],
  );
}

function lastSegment(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function songFileIn(id: number, source: string) {
  return `${artworkDir("song", id)}/${lastSegment(source)}`;
}

export class PlanFiles {
  readonly moves = new Array<MergeFileMove>();
  /** Files added to folders that already exist. */
  readonly addedFiles = new Array<string>();
  /** Folders that don't exist yet, whose contents are all this merge's. */
  readonly newFolders = new Set<string>();
  /** Existing rows given covers. */
  readonly artworkFills = new Array<{
    kind: ArtworkKind;
    id: number;
    artworkPath: string | null;
  }>();
  readonly ids: MergeIds;
  readonly #fs: PathIndex;
  readonly #targets = new Set<string>();
  readonly #filled = new Set<string>();

  constructor(fs: PathIndex, ids: MergeIds) {
    this.#fs = fs;
    this.ids = ids;
  }

  /** A fresh id, past any folder a failed delete or restore left behind. */
  allocate(table: keyof MergeIds, kind: ArtworkKind) {
    do this.ids[table] += 1;
    while (this.#fs.exists("library", artworkDir(kind, this.ids[table])));
    this.newFolders.add(artworkDir(kind, this.ids[table]));
    return this.ids[table];
  }

  move(from: string, to: string) {
    if (this.#targets.has(to)) return;
    this.#targets.add(to);
    this.moves.push({ from, to });
  }

  /** Moves a file into an existing row's folder, which may not exist yet. */
  #moveIntoExisting(folder: string, from: string, to: string) {
    if (this.#fs.exists("library", folder)) this.addedFiles.push(to);
    else this.newFolders.add(folder);
    this.move(from, to);
  }

  /** A backup row's cover files, and their names in an id folder. */
  #covers(kind: ArtworkKind, row: WithCovers) {
    if (row.artworkVersion === null) return [];
    if (row.artworkPath !== null) {
      const path = coverFilePath(kind, row);
      return path !== null && this.#fs.exists("backup", path)
        ? [{ from: path, name: COVER_FILE }]
        : [];
    }
    return COVER_SIZES.map((size) => ({
      from: legacyArtworkPath({ id: row.id, kind }, size),
      name: `cover_${size}.jpg`,
    })).filter(({ from }) => this.#fs.exists("backup", from));
  }

  /** The cover columns of a row whose files were just moved to `dir`. */
  #cover(row: WithCovers, dir: string, moved: number): MergeCover {
    if (moved === 0) return { artworkPath: null, artworkVersion: null };
    return {
      artworkPath: row.artworkPath === null ? null : `${dir}/${COVER_FILE}`,
      artworkVersion: row.artworkVersion,
    };
  }

  /** Moves a backup row's covers to its new id; returns its cover columns. */
  newCovers(kind: ArtworkKind, row: WithCovers, id: number) {
    const dir = artworkDir(kind, id);
    const covers = this.#covers(kind, row);
    for (const { from, name } of covers) this.move(from, `${dir}/${name}`);
    return this.#cover(row, dir, covers.length);
  }

  /**
   * Gives an existing row the backup's covers, if it has none and no cover
   * file is in the way. Returns whether it did.
   */
  fillCovers(kind: ArtworkKind, row: WithCovers, existing: WithCovers) {
    const key = `${kind}:${String(existing.id)}`;
    if (existing.artworkVersion !== null || this.#filled.has(key)) return false;
    const covers = this.#covers(kind, row);
    const dir = artworkDir(kind, existing.id);
    const inTheWay = [COVER_FILE, "cover_full.jpg", "cover_small.jpg"].some(
      (name) => this.#fs.exists("library", `${dir}/${name}`),
    );
    if (covers.length === 0 || inTheWay) return false;
    this.#filled.add(key);
    for (const { from, name } of covers) {
      this.#moveIntoExisting(dir, from, `${dir}/${name}`);
    }
    const { artworkPath } = this.#cover(row, dir, covers.length);
    this.artworkFills.push({ artworkPath, id: existing.id, kind });
    return true;
  }

  /** Gives a song missing its file the backup's; returns where it'll be, if it can. */
  fillAudio(songId: number, source: string) {
    const to = songFileIn(songId, source);
    if (this.#fs.exists("library", to)) return null;
    this.#moveIntoExisting(artworkDir("song", songId), source, to);
    return to;
  }
}
