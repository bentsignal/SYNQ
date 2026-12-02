import { Directory, File } from "expo-file-system";

import type { ArtworkRef } from "@synq/db";
import { artworkPath } from "@synq/db";
import { documentFile } from "@synq/db/expo";

import type { ExportKind } from "./export-manifest";
import {
  EXPORT_COVER,
  EXPORT_FOLDER,
  EXPORT_MANIFEST,
  exportManifest,
} from "./export-manifest";

/** What a zip is, for its manifest: a playlist brings its cover along. */
export interface ZipSubject {
  kind: ExportKind;
  name: string;
  cover?: ArtworkRef | null;
}

/**
 * Writes the zip's `.synq` folder: its manifest, and a playlist's cover.
 * Optional to whoever opens the zip, so a failure leaves it out.
 */
export function writeManifest(
  folder: Directory,
  subject: ZipSubject,
  songs: readonly string[],
) {
  try {
    const meta = new Directory(folder, EXPORT_FOLDER);
    meta.create({ idempotent: true });
    const cover =
      subject.cover === undefined || subject.cover === null
        ? null
        : documentFile(artworkPath(subject.cover, "full"));
    const hasCover = cover?.exists === true;
    if (cover !== null && hasCover)
      cover.copySync(new File(meta, EXPORT_COVER));
    new File(meta, EXPORT_MANIFEST).write(
      JSON.stringify(
        exportManifest({
          cover: hasCover ? EXPORT_COVER : null,
          kind: subject.kind,
          name: subject.name,
          songs,
        }),
      ),
    );
  } catch {
    // The songs are what matter.
  }
}
