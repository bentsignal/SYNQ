import { Alert } from "react-native";
import { listContents, unzip } from "react-native-zip-archive";
import { Directory, File, Paths } from "expo-file-system";

import { fileIn } from "@synq/db/expo";

import type { ImportSource } from "./pipeline";
import type { ZipSong } from "./zip-songs";
import { pathOf } from "~/features/backup/backup";
import {
  EXPORT_FOLDER,
  EXPORT_MANIFEST,
  exportManifestFrom,
  inManifestOrder,
} from "~/features/export/export-manifest";
import { videoImportAvailable } from "~/features/media/native";
import { audioExtension, fileExtension, isVideo } from "./clean-tags";
import { addImportSources, setIncoming } from "./session";
import { playlistFromZip } from "./zip-playlist";
import { isZip, planZipImport } from "./zip-songs";

/**
 * Importing picked zips, such as an album or playlist someone exported from
 * SYNQ: the songs inside import as if they'd been picked one by one, in the
 * order the zip's folders list them. Each zip is unzipped into the cache,
 * its songs handed to the queue (which moves them into the library), and
 * the zip and everything else it held deleted.
 */

/** Where zips are unzipped, and their songs wait for the queue. */
const STAGING = new Directory(Paths.cache, "zip-import");

/** Songs picked zips will still hand to the queue. */
let incoming = 0;
/** Zips unzip one at a time, pick after pick. */
let unzipping = Promise.resolve();

function changeIncoming(by: number) {
  incoming += by;
  setIncoming("zip", incoming);
}

/** Audio, and videos when this build can extract their sound. */
function imports(name: string) {
  return (
    audioExtension(name) !== null || (videoImportAvailable() && isVideo(name))
  );
}

function deleteQuietly(entry: File | Directory) {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Only cache, which iOS clears when it needs the space.
  }
}

/** A zip that won't import, with what to tell the person. */
class ZipImportError extends Error {
  constructor(
    readonly title: string,
    message: string,
  ) {
    super(message);
  }
}

/** The songs in a picked zip, from its table of contents. */
async function zipSongs(zip: ImportSource) {
  const entries = await listContents(pathOf(new File(zip.uri))).catch(() => {
    throw new ZipImportError(
      `Couldn't Open “${zip.name}”`,
      "It isn't a zip SYNQ can read.",
    );
  });
  const plan = planZipImport(entries, imports);
  if (plan.kind === "backup") {
    throw new ZipImportError(
      "This Is a SYNQ Backup",
      "To add its library, use Restore from Backup in Settings, under Backup & Restore.",
    );
  }
  if (plan.kind === "encrypted") {
    throw new ZipImportError(
      `Couldn't Open “${zip.name}”`,
      "SYNQ can't open password-protected zips.",
    );
  }
  if (plan.songs.length === 0) {
    throw new ZipImportError(
      `No Songs in “${zip.name}”`,
      videoImportAvailable()
        ? "SYNQ imports MP3, M4A, AAC, FLAC, and WAV files, and the sound of videos."
        : "SYNQ imports MP3, M4A, AAC, FLAC, and WAV files.",
    );
  }
  return plan;
}

/** What a listed zip holds to import. */
interface ZipContents {
  songs: readonly ZipSong[];
  /** Where its export manifest is, if it has one (`manifestFolder`). */
  manifestFolder: string | null;
}

/** Moves an unzipped song out, named by its key, ready for the queue. */
async function stageSong(extracted: Directory, song: ZipSong, key: string) {
  const staged = new File(
    STAGING,
    `${key}.${fileExtension(song.name) ?? "audio"}`,
  );
  // A song that didn't come out is still handed over: reading it fails, and
  // the batch names it with the others that failed.
  await Promise.resolve()
    .then(() => fileIn(extracted, song.path).move(staged))
    .catch(() => undefined);
  return { key, mimeType: null, name: song.name, uri: staged.uri };
}

/** The export manifest in an unzipped zip, or null if it has none it can read. */
function readManifest(extracted: Directory, folder: string | null) {
  if (folder === null) return null;
  try {
    const prefix = folder === "" ? "" : `${folder}/`;
    const file = fileIn(
      extracted,
      `${prefix}${EXPORT_FOLDER}/${EXPORT_MANIFEST}`,
    );
    return exportManifestFrom(JSON.parse(file.textSync()));
  } catch {
    return null;
  }
}

/** Moves a playlist's cover out of the unzipped folder; null if it can't. */
async function stageCover(cover: File, zip: ImportSource) {
  const staged = new File(STAGING, `${zip.key}-cover.jpg`);
  return Promise.resolve()
    .then(() => cover.move(staged))
    .then(
      () => staged,
      () => null,
    );
}

/**
 * A playlist export's songs in its order, each but the unlisted ones
 * joining the playlist as it imports (`playlistFromZip`). Its cover is
 * moved out of the unzipped folder first. Any other zip's songs as they are.
 */
async function withPlaylist(
  zip: ImportSource,
  extracted: Directory,
  contents: ZipContents,
) {
  const manifest = readManifest(extracted, contents.manifestFolder);
  if (manifest?.kind !== "playlist" || contents.manifestFolder === null) {
    return { listed: 0, onImported: undefined, songs: contents.songs };
  }
  const prefix =
    contents.manifestFolder === "" ? "" : `${contents.manifestFolder}/`;
  const cover =
    manifest.cover === null
      ? null
      : await stageCover(
          fileIn(extracted, `${prefix}${EXPORT_FOLDER}/${manifest.cover}`),
          zip,
        );
  const ordered = inManifestOrder(
    contents.songs,
    manifest,
    contents.manifestFolder,
  );
  return {
    listed: ordered.listed,
    onImported: playlistFromZip(manifest.name, cover),
    songs: ordered.songs,
  };
}

/** Unzips a zip and moves its songs out, ready for the queue. */
async function unzipSongs(zip: ImportSource, contents: ZipContents) {
  const bytes = contents.songs.reduce((total, song) => total + song.size, 0);
  if (Paths.availableDiskSpace < bytes) {
    throw new ZipImportError(
      `Couldn't Import “${zip.name}”`,
      "There isn't enough free space on this iPhone.",
    );
  }
  const extracted = new Directory(STAGING, `${zip.key}-unzipped`);
  extracted.create({ idempotent: true, intermediates: true });
  await unzip(pathOf(new File(zip.uri)), pathOf(extracted)).catch(() => {
    deleteQuietly(extracted);
    throw new ZipImportError(
      `Couldn't Open “${zip.name}”`,
      "The zip may be damaged.",
    );
  });
  // The playlist is extra: anything wrong with it, and the songs import alone.
  const { listed, onImported, songs } = await withPlaylist(
    zip,
    extracted,
    contents,
  ).catch(() => ({ listed: 0, onImported: undefined, songs: contents.songs }));
  // Renames within the cache, so they can all go at once.
  const staged = await Promise.all(
    songs.map(async (song, index) => {
      const source = await stageSong(
        extracted,
        song,
        `${zip.key}-${String(index)}`,
      );
      return index < listed ? { ...source, onImported } : source;
    }),
  );
  // What's left is what the zip held besides songs.
  deleteQuietly(extracted);
  return staged;
}

/** A zip's table of contents read, or why it can't import. */
type Listing = { contents: ZipContents } | { error: unknown };

function listZip(zip: ImportSource) {
  return zipSongs(zip).then(
    (contents): Listing => ({ contents }),
    (error: unknown): Listing => ({ error }),
  );
}

/** Unzips a listed zip, failing with why it couldn't be listed. */
async function unzipListed(zip: ImportSource, listing: Listing) {
  if ("error" in listing) throw listing.error;
  return unzipSongs(zip, listing.contents);
}

function reportFailure(zip: ImportSource, error: unknown) {
  if (error instanceof ZipImportError) {
    Alert.alert(error.title, error.message);
  } else {
    Alert.alert(`Couldn't Import “${zip.name}”`, "Try again.");
  }
}

/** Imports one picked zip's songs; says why when it can't. Never rejects. */
async function importZip(zip: ImportSource, listing: Listing) {
  const count = "contents" in listing ? listing.contents.songs.length : 0;
  await unzipListed(zip, listing).then(addImportSources, (error: unknown) => {
    reportFailure(zip, error);
  });
  deleteQuietly(new File(zip.uri));
  changeIncoming(-count);
}

/** One picked file: a zip's songs, or the file as it is. */
async function importSource(
  source: ImportSource,
  listing: Promise<Listing> | undefined,
) {
  if (listing === undefined) addImportSources([source]);
  else await importZip(source, await listing);
}

/**
 * Imports what Import Files picked: songs and videos as they are, and the
 * songs inside zips, in the order they were picked. The batch counts every
 * zip's songs from the start (`setIncoming`), from each zip's table of
 * contents, and imports while later zips unzip.
 */
export function importPicked(sources: readonly ImportSource[]) {
  const zips = sources.filter((source) => isZip(source.name, source.mimeType));
  if (zips.length === 0) {
    addImportSources(sources);
    return;
  }
  const listings = new Map(zips.map((zip) => [zip.key, listZip(zip)]));
  unzipping = unzipping
    .then(async () => {
      STAGING.create({ idempotent: true, intermediates: true });
      const listed = await Promise.all(listings.values());
      changeIncoming(
        listed.reduce(
          (total, listing) =>
            total + ("contents" in listing ? listing.contents.songs.length : 0),
          0,
        ),
      );
      // In the order picked: each zip waits for the one before it.
      await sources.reduce(
        (previous, source) =>
          previous.then(() => importSource(source, listings.get(source.key))),
        Promise.resolve(),
      );
    })
    .catch(() => {
      // Nothing more is coming from this pick, and the next counts afresh.
      incoming = 0;
      setIncoming("zip", 0);
      Alert.alert("Couldn't Import Files", "Try again.");
    });
}
