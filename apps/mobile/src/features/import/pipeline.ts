import { Directory, File, Paths } from "expo-file-system";

import { addSongs, deleteSongs, setArtwork, setArtworkPath } from "@synq/db";
import { documentFile } from "@synq/db/expo";

import type { NativeAudioInfo } from "~/features/media/native";
import type { RawTags } from "~/features/media/song-tags";
import { libraryDb } from "~/features/library/database";
import { withLibraryFiles } from "~/features/library/library-files";
import { withFileSource } from "~/features/media/file-source";
import { synqMedia } from "~/features/media/native";
import { readEmbeddedTags } from "~/features/media/retag";
import {
  audioMimeType,
  cleanTags,
  extractedAudioName,
  isVideo,
} from "./clean-tags";

/** Where imports stage their work; cleared whenever the queue is idle. */
export const IMPORT_DIRECTORY = new Directory(Paths.cache, "import");

/** A file to import: picked in Files or Photos, or received over Wi-Fi. A
 * video's sound is what imports. */
export interface ImportSource {
  /** Unique among the files being imported. */
  key: string;
  /** The file's name as it will be stored. */
  name: string;
  /** A file in the app's cache, which the import moves into the library. */
  uri: string;
  mimeType: string | null;
  /** Called with the song's id once it's in the library. */
  onImported?: (songId: number) => void;
}

/** A source read and ready to import. */
export interface ReadSong {
  title: string;
  /** The raw artist tag; the library splits it into artists. */
  artists: string | null;
  album: string | null;
  /** The raw album artist tag, split the same way. */
  albumArtists: string | null;
  compilation: boolean;
  year: number | null;
  track: number | null;
  durationMs: number;
  mimeType: string | null;
  /** The cover rendered from the embedded artwork, in the staging folder. */
  cover: File | null;
  /** A video's sound, in the staging folder: what goes in the library. */
  extracted?: { name: string; uri: string };
}

/**
 * This batch's albums that another same-named song without an album artist
 * can still join (docs/rewrite.md → Same-named albums). A batch ends when the
 * queue goes idle, which is when `clearImportStaging` runs.
 */
const openAlbums = new Set<number>();

function stagingFor(key: string) {
  return new Directory(IMPORT_DIRECTORY, "items", key);
}

function rawTags(info: NativeAudioInfo) {
  return {
    album: info.album ?? null,
    albumArtist: null,
    artist: info.artist ?? null,
    compilation: false,
    title: info.title ?? null,
    track: info.track ?? null,
    year: info.year ?? null,
  } satisfies RawTags;
}

/** A tag SYNQ can't parse is no reason to refuse a file that plays. */
function embeddedTagsOf(source: ImportSource) {
  try {
    return withFileSource(new File(source.uri), (bytes) =>
      readEmbeddedTags(bytes, source.name),
    );
  } catch {
    return null;
  }
}

/**
 * What SYNQ reads from the file itself wins over AVFoundation, which skips
 * FLAC, ID3v2.2, extended headers, album artists, and the compilation flag,
 * and takes the first picture rather than the front cover. Its cover is
 * written to `artwork`. AVFoundation still fills in the rest (ID3v1).
 */
function withEmbeddedTags(
  source: ImportSource,
  raw: RawTags,
  artwork: File,
  hasArtwork: boolean,
) {
  const embedded = embeddedTagsOf(source);
  if (embedded === null) return { hasArtwork, tags: raw };
  const tags = {
    album: embedded.tags.album ?? raw.album,
    albumArtist: embedded.tags.albumArtist,
    artist: embedded.tags.artist ?? raw.artist,
    compilation: embedded.tags.compilation,
    title: embedded.tags.title ?? raw.title,
    track: embedded.tags.track ?? raw.track,
    year: embedded.tags.year ?? raw.year,
  } satisfies RawTags;
  if (embedded.artwork === null) return { hasArtwork, tags };
  artwork.write(embedded.artwork);
  return { hasArtwork: true, tags };
}

/** Renders the cover from embedded artwork; null if the image is broken. */
function renderCover(staging: Directory, artwork: File) {
  const cover = new File(staging, "cover.jpg");
  return synqMedia()
    .writeCover(artwork.uri, cover.uri)
    .then(
      () => cover,
      () => null,
    );
}

/**
 * A video's sound as an M4A file in its staging folder. Its tags come from
 * the sound alone: a video's own (a recording's date, say) aren't a song's.
 */
async function extractAudio(source: ImportSource, staging: Directory) {
  const extract = synqMedia().extractAudio;
  if (extract === undefined) {
    throw new Error("This version of SYNQ can't import videos.");
  }
  const audio = new File(staging, "audio.m4a");
  await extract(source.uri, audio.uri);
  return {
    ...source,
    mimeType: "audio/mp4",
    name: extractedAudioName(source.name),
    uri: audio.uri,
  } satisfies ImportSource;
}

/** A video's middle frame, written to `artwork`: its song's cover. */
async function videoFrame(video: ImportSource, artwork: File) {
  const write = synqMedia().writeVideoFrame;
  if (write === undefined) return false;
  return write(video.uri, artwork.uri).catch(() => false);
}

/**
 * Reads a file's tags, duration, and artwork (rendering the cover into
 * its staging folder). A video's sound is extracted first, and its middle
 * frame is the cover. Throws when the file isn't playable audio.
 */
export async function readSource(source: ImportSource) {
  const staging = stagingFor(source.key);
  staging.create({ idempotent: true, intermediates: true });
  const audio = isVideo(source.name)
    ? await extractAudio(source, staging)
    : source;
  const artwork = new File(staging, "artwork");
  const info = await synqMedia().readAudioFile(audio.uri, artwork.uri);
  const read = withEmbeddedTags(audio, rawTags(info), artwork, info.hasArtwork);
  const hasArtwork =
    read.hasArtwork ||
    (audio !== source && (await videoFrame(source, artwork)));
  const cover = hasArtwork ? await renderCover(staging, artwork) : null;
  return {
    ...cleanTags(audio.name, read.tags),
    cover,
    durationMs: info.durationMs,
    mimeType: audioMimeType(audio.name, audio.mimeType),
    ...(audio === source
      ? {}
      : { extracted: { name: audio.name, uri: audio.uri } }),
  } satisfies ReadSong;
}

async function moveInto(file: File, destination: File) {
  if (destination.exists) destination.delete();
  await file.move(destination);
}

/**
 * Adds a read song to the library: the row (finding or creating its
 * artists and album), then its audio and cover moved into its id folders,
 * which `organizeLibrarySoon` names once the batch is in. The caller
 * refreshes library screens afterwards, once the files are in place, so a
 * new song never shows without its artwork. If the audio can't be moved,
 * the row is removed again. Returns the song's id.
 */
export function importSong(source: ImportSource, read: ReadSong) {
  return withLibraryFiles(() => addImported(source, read));
}

async function addImported(source: ImportSource, read: ReadSong) {
  const db = libraryDb();
  const audioFile = read.extracted ?? source;
  const [added] = addSongs(
    db,
    [
      {
        album: read.album,
        albumArtists: read.albumArtists,
        artists: read.artists,
        compilation: read.compilation,
        durationMs: read.durationMs,
        fileName: audioFile.name,
        hasArtwork: read.cover !== null,
        mimeType: read.mimeType,
        title: read.title,
        track: read.track,
        year: read.year,
      },
    ],
    { openAlbums },
  ).value;
  if (added === undefined) throw new Error("The song wasn't added.");
  try {
    const audio = documentFile(added.filePath);
    audio.parentDirectory.create({ idempotent: true, intermediates: true });
    await moveInto(new File(audioFile.uri), audio);
  } catch (error) {
    deleteSongs(db, [added.id]);
    const folder = new Directory(Paths.document, "library", String(added.id));
    if (folder.exists) folder.delete();
    throw error;
  }
  const target = added.artworkTarget;
  if (target !== null && read.cover !== null) {
    const path = `${target.dir}/cover.jpg`;
    try {
      const cover = documentFile(path);
      cover.parentDirectory.create({ idempotent: true, intermediates: true });
      await moveInto(read.cover, cover);
      setArtworkPath(db, { id: target.id, kind: target.kind, path });
    } catch {
      // The song stays; it just has no artwork.
      setArtwork(db, { id: target.id, kind: target.kind, present: false });
    }
  }
  return added.id;
}

/** Removes a source's staged files (its copy, extracted sound, artwork, and
 * cover). */
export function discardSource(source: ImportSource) {
  for (const entry of [new File(source.uri), stagingFor(source.key)]) {
    try {
      if (entry.exists) entry.delete();
    } catch {
      // Staging lives in the cache, which iOS clears anyway.
    }
  }
}

/** Clears everything imports staged. The next import starts a new batch. */
export function clearImportStaging() {
  openAlbums.clear();
  try {
    if (IMPORT_DIRECTORY.exists) IMPORT_DIRECTORY.delete();
  } catch {
    // As above: only cache.
  }
}
