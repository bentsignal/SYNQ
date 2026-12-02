import type { Equalizer } from "@synq/audio";
import type { SongListItem } from "@synq/db";

import {
  currentEqualizerChoices,
  getEqualizerPreview,
  resolveForSong,
} from "./choices";
import { isFlat } from "./curves";
import { getGlobalEqualizer } from "./global";

/**
 * The equalizer native plays a song with: null when the global switch is
 * off or the curve is flat, so native passes the audio through untouched.
 */
export function nativeEqualizerFor(song: Pick<SongListItem, "id" | "albums">) {
  const global = getGlobalEqualizer();
  if (!global.enabled) return null;
  const { curve } = resolveForSong(song, {
    choices: currentEqualizerChoices(),
    global: global.curve,
    preview: getEqualizerPreview(),
  });
  return isFlat(curve) ? null : (curve satisfies Equalizer);
}

export function sameEqualizer(
  a: Equalizer | null | undefined,
  b: Equalizer | null | undefined,
) {
  if (a == null || b == null) return a == b;
  return (
    a.preampDb === b.preampDb &&
    a.gainsDb.length === b.gainsDb.length &&
    a.gainsDb.every((gain, band) => gain === b.gainsDb[band])
  );
}
