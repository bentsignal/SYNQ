/**
 * What an export zip says about itself, in a hidden `.synq` folder beside
 * its songs: what it was (a playlist, an album, an artist, or songs), its
 * name, its songs in order, and a playlist's cover. Importing the zip into
 * SYNQ uses it to make the playlist again; anywhere else it's ignored, and
 * the songs are just files.
 */

export const EXPORT_FORMAT = "synq-export";
/** Raise when the manifest changes in a way older apps can't read. */
export const EXPORT_VERSION = 1;

/** The manifest's folder, beside the songs. Hidden, so it stays out of the way. */
export const EXPORT_FOLDER = ".synq";
export const EXPORT_MANIFEST = "export.json";
export const EXPORT_COVER = "cover.jpg";

const KINDS = ["playlist", "album", "artist", "songs"] as const;

export type ExportKind = (typeof KINDS)[number];

export interface ExportManifest {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: number;
  readonly kind: ExportKind;
  readonly name: string;
  /** The songs' file names in the zip, in order. */
  readonly songs: readonly string[];
  /** The cover's file name in the `.synq` folder, if it has one. */
  readonly cover: string | null;
}

/** The manifest an export writes. */
export function exportManifest(manifest: {
  kind: ExportKind;
  name: string;
  songs: readonly string[];
  cover: string | null;
}) {
  return {
    ...manifest,
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
  } satisfies ExportManifest;
}

function isKind(value: unknown) {
  return KINDS.find((kind) => kind === value) ?? null;
}

function text(value: unknown) {
  return typeof value === "string" ? value : null;
}

/** A cover's file name in the `.synq` folder: a plain name, nothing else. */
function coverName(value: unknown) {
  const name = text(value);
  return name === null || name === "" || name.includes("/") ? null : name;
}

/** The songs' names, dropping any entry that isn't one. */
function songNames(value: unknown) {
  return Array.isArray(value)
    ? value.flatMap((song: unknown) => (typeof song === "string" ? [song] : []))
    : null;
}

/** A version this app can read. */
function readableVersion(value: unknown) {
  return typeof value === "number" && value >= 1 && value <= EXPORT_VERSION
    ? value
    : null;
}

/**
 * A parsed manifest, or null when it isn't one this version can read. A
 * bad song entry is dropped rather than failing the whole manifest.
 */
export function exportManifestFrom(json: unknown) {
  if (typeof json !== "object" || json === null) return null;
  if (Reflect.get(json, "format") !== EXPORT_FORMAT) return null;
  const version = readableVersion(Reflect.get(json, "version"));
  const kind = isKind(Reflect.get(json, "kind"));
  const name = text(Reflect.get(json, "name"));
  const songs = songNames(Reflect.get(json, "songs"));
  if (version === null || kind === null || name === null || songs === null) {
    return null;
  }
  return {
    cover: coverName(Reflect.get(json, "cover")),
    format: EXPORT_FORMAT,
    kind,
    name,
    songs,
    version,
  } satisfies ExportManifest;
}

/**
 * Where a zip's manifest is: at its root, as SYNQ writes it, or one folder
 * down, in a zip someone unzipped and zipped again. Returns the folder that
 * holds `.synq` ("" for the root), or null when there's no manifest.
 */
export function manifestFolder(paths: readonly string[]) {
  for (const path of paths) {
    const parts = path.split("/").filter((part) => part !== "");
    const at = parts.length - 2;
    if (
      (at === 0 || at === 1) &&
      parts[at] === EXPORT_FOLDER &&
      parts[at + 1] === EXPORT_MANIFEST &&
      parts[0] !== "__MACOSX"
    ) {
      return parts.slice(0, at).join("/");
    }
  }
  return null;
}

/**
 * Puts a zip's songs in the manifest's order, matched by path, with the
 * songs it doesn't list after them as they were. Also returns which songs
 * the manifest lists, by their new place.
 */
export function inManifestOrder<Song extends { path: string }>(
  songs: readonly Song[],
  manifest: ExportManifest,
  folder: string,
) {
  const prefix = folder === "" ? "" : `${folder}/`;
  const byPath = new Map(songs.map((song) => [song.path, song]));
  const listed = new Array<Song>();
  for (const name of manifest.songs) {
    const song = byPath.get(`${prefix}${name}`);
    if (song === undefined) continue;
    listed.push(song);
    byPath.delete(song.path);
  }
  const rest = songs.filter((song) => byPath.has(song.path));
  return { listed: listed.length, songs: [...listed, ...rest] };
}

/** "Road Trip", then "Road Trip 2": a playlist name not yet taken. */
export function nextPlaylistName(name: string, attempt: number) {
  return attempt === 1 ? name : `${name} ${String(attempt)}`;
}
