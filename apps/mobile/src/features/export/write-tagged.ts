import type { File } from "expo-file-system";

import type { SongTags } from "~/features/media/song-tags";
import { applyPatches, withFileSource } from "~/features/media/file-source";
import { synqMedia } from "~/features/media/native";
import {
  matchesExtension,
  planRetag,
  sniffAudio,
} from "~/features/media/retag";

/** AVFoundation's passthrough remux, for the M4A files `planRetag` leaves out. */
async function writeMp4Natively(
  source: File,
  destination: File,
  tags: SongTags,
  cover: File | null,
) {
  await synqMedia().tagMp4(
    source.uri,
    destination.uri,
    {
      album: tags.album,
      artist: tags.artists.length > 0 ? tags.artists.join(", ") : null,
      title: tags.title === "" ? null : tags.title,
      track: tags.track,
      year: tags.year,
    },
    cover?.uri ?? null,
  );
  return true;
}

/**
 * Writes `tags` into `destination`, a copy of `source`, in the file's own
 * tag format. False when it has none SYNQ can write.
 */
export async function writeTagged(
  source: File,
  destination: File,
  tags: SongTags,
  cover: File | null,
) {
  const { format, plan } = withFileSource(source, (bytes) => ({
    format: sniffAudio(bytes, source.name),
    plan: planRetag(bytes, source.name, tags),
  }));
  if (plan === null) {
    return format === "mp4" && matchesExtension(format, source.name)
      ? writeMp4Natively(source, destination, tags, cover)
      : false;
  }
  await synqMedia().spliceFile(
    source.uri,
    destination.uri,
    plan.skip,
    plan.head,
  );
  applyPatches(destination, plan.patches);
  return true;
}
