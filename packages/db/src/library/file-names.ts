/**
 * What the library's files are called (docs/rewrite.md → On disk):
 *
 * ```
 * Songs/{Artists} - {Title}.{ext}
 * Song Covers/{Artists} - {Title}.jpg     a song's own artwork
 * Album Covers/{Album Artists} - {Album}.jpg
 * Artist Photos/{Name}.jpg
 * Playlist Covers/{Name}.jpg
 * ```
 *
 * When a name is taken, a number follows it (`Title 2.mp3`). A file already
 * named for what it holds keeps its name, number and all, so nothing moves
 * twice. `organize.ts` does the moving.
 */

/** The folders in `Documents/` the library's files are named into. */
export const LIBRARY_FOLDERS = {
  songs: "Songs",
  song: "Song Covers",
  album: "Album Covers",
  artist: "Artist Photos",
  playlist: "Playlist Covers",
} as const;

/**
 * 2.5.2's folders of id folders, which empty as their files are named. Every
 * new name differs from these ignoring case, so neither can land in the other
 * on a case-insensitive volume.
 */
export const LEGACY_LIBRARY_FOLDERS = [
  "library",
  "albums",
  "artists",
  "playlists",
] as const;

/** A name stays well inside APFS's 255 bytes, with room for ` 99.flac`. */
const MAX_STEM_BYTES = 200;

function utf8Length(character: string) {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

function truncated(text: string, maxBytes: number) {
  let bytes = 0;
  let out = "";
  for (const character of text) {
    bytes += utf8Length(character);
    if (bytes > maxBytes) break;
    out += character;
  }
  return out;
}

/**
 * Text as one safe file name: no slashes or colons (`AC/DC` is `AC_DC`, as
 * Apple's Music app names files), no control characters, no leading dot (a
 * hidden file), and not too long. Empty when nothing's left.
 */
export function fileStem(text: string) {
  const cleaned = text
    .normalize("NFC")
    .replace(/[\t\n\r]/gu, " ")
    .replace(/\p{Cc}/gu, "")
    .replace(/[/\\:]/gu, "_")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/^[.\s]+/u, "");
  return truncated(cleaned, MAX_STEM_BYTES)
    .replace(/[.\s]+$/u, "")
    .trim();
}

/** `Artists - Name`, or the name alone without artists. */
function credited(artistNames: readonly string[], name: string) {
  const by = fileStem(artistNames.join(", "));
  return by === "" ? name : fileStem(`${by} - ${name}`);
}

export function lastSegment(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function parentOf(path: string) {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** `Song.mp3` as `Song` and `.mp3`; a name without a dot has no extension. */
export function splitName(name: string) {
  const dot = name.lastIndexOf(".");
  return dot <= 0
    ? { stem: name, extension: "" }
    : { stem: name.slice(0, dot), extension: name.slice(dot) };
}

/** A song's name: `Artists - Title`, or its file's own name without a title. */
export function songStem(
  title: string,
  artistNames: readonly string[],
  filePath: string | null,
) {
  const own =
    filePath === null ? "" : fileStem(splitName(lastSegment(filePath)).stem);
  return credited(artistNames, fileStem(title) || own || "Untitled");
}

export function albumStem(name: string, artistNames: readonly string[]) {
  return credited(artistNames, fileStem(name) || "Untitled Album");
}

export function artistStem(name: string) {
  return fileStem(name) || "Unknown Artist";
}

export function playlistStem(name: string) {
  return fileStem(name) || "Playlist";
}

/** Names compare as APFS may: ignoring Unicode normalization and case. */
export function nameKey(name: string) {
  return name.normalize("NFC").toLowerCase();
}

/**
 * Whether `path` is already named for `stem`: in `folder`, with the same
 * extension, as `stem` or `stem N` (N from 2, the numbers `pick` gives).
 */
export function isNamed(
  path: string,
  folder: string,
  stem: string,
  extension: string,
) {
  if (parentOf(path) !== folder) return false;
  const name = splitName(lastSegment(path).normalize("NFC"));
  if (name.extension.toLowerCase() !== extension.toLowerCase()) return false;
  if (name.stem === stem) return true;
  const numbered = /^(.*) (\d+)$/u.exec(name.stem);
  return (
    numbered !== null &&
    numbered[1] === stem &&
    Number(numbered[2]) >= 2 &&
    !numbered[2]?.startsWith("0")
  );
}

/** The names in a folder; null when there's no such folder. */
export type ListFolder = (folder: string) => readonly string[] | null;

/** The names in each folder, on disk or recorded, and the ones handed out. */
export class FolderNames {
  readonly #list: ListFolder;
  readonly #taken = new Map<string, Set<string>>();

  constructor(list: ListFolder) {
    this.#list = list;
  }

  #names(folder: string) {
    let names = this.#taken.get(folder);
    if (names === undefined) {
      names = new Set((this.#list(folder) ?? []).map(nameKey));
      this.#taken.set(folder, names);
    }
    return names;
  }

  reserve(path: string) {
    this.#names(parentOf(path)).add(nameKey(lastSegment(path)));
  }

  /**
   * The first free name for `stem` in `folder`, now taken. The file's own
   * name (`current`) isn't in its way, so a change of case renames in place.
   */
  pick(
    folder: string,
    stem: string,
    extension: string,
    current: string | null,
  ) {
    const names = this.#names(folder);
    const own =
      current !== null && parentOf(current) === folder
        ? nameKey(lastSegment(current))
        : null;
    for (let number = 1; ; number += 1) {
      const name =
        number === 1 ? `${stem}${extension}` : `${stem} ${number}${extension}`;
      const key = nameKey(name);
      if (!names.has(key) || key === own) {
        names.add(key);
        return `${folder}/${name}`;
      }
    }
  }
}
