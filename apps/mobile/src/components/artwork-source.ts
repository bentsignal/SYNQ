import type { ArtworkRef } from "@synq/db";

/**
 * A cover file from outside the library, such as an Apple Music song's,
 * written to Caches (`features/apple-music/artwork.ts`). `id` names it.
 */
export interface FileArtwork {
  kind: "file";
  id: string;
  uri: string;
}

/** A library cover or a cover file. */
export type ArtworkSource = ArtworkRef | FileArtwork;

/** A key that changes whenever the cover does, for caches. */
export function artworkCacheKey(artwork: ArtworkSource) {
  return artwork.kind === "file"
    ? `file:${artwork.id}`
    : `${artwork.kind}:${artwork.id}:${artwork.version}`;
}
