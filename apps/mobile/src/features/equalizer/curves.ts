import type { AlbumEqualizer, EqualizerCurve, SongEqualizer } from "@synq/db";

/** Each band's label, low to high (`EQUALIZER_FREQUENCIES` in `@synq/audio`). */
export const BAND_LABELS = [
  "32",
  "64",
  "125",
  "250",
  "500",
  "1K",
  "2K",
  "4K",
  "8K",
  "16K",
] as const;

/** How far a band or the preamp goes either way, in decibels. */
export const LIMIT_DB = 12;

export const FLAT = {
  gainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  preampDb: 0,
} satisfies EqualizerCurve;

export interface Preset {
  name: string;
  curve: EqualizerCurve;
  /**
   * The preamp it had in 3.0, before native made room for boosts itself.
   * A curve chosen then still goes by the preset's name.
   */
  earlierPreampDb: number;
}

function preset(name: string, gainsDb: number[], earlierPreampDb = 0) {
  return {
    curve: { gainsDb, preampDb: 0 },
    earlierPreampDb,
    name,
  } satisfies Preset;
}

/**
 * Starting points for a curve. None lowers the preamp: native turns a curve
 * down by as much as its bands boost, so a loud master doesn't clip.
 */
export const PRESETS = [
  preset("Flat", FLAT.gainsDb),
  preset("Bass Boost", [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], -3),
  preset("Bass Reducer", [-6, -5, -4, -2, 0, 0, 0, 0, 0, 0]),
  preset("Treble Boost", [0, 0, 0, 0, 0, 0, 2, 4, 5, 6], -3),
  preset("Treble Reducer", [0, 0, 0, 0, 0, 0, -2, -4, -5, -6]),
  preset("Vocal Boost", [-2, -2, -1, 0, 2, 4, 4, 3, 1, 0], -2),
  preset("Loudness", [5, 4, 2, 0, -1, 0, 0, 1, 3, 4], -3),
  preset("Acoustic", [4, 4, 3, 1, 2, 2, 3, 3, 3, 2], -2),
  preset("Electronic", [4, 3, 1, 0, -2, 2, 1, 1, 3, 4], -2),
  preset("Rock", [5, 4, 3, 1, -1, -1, 1, 3, 4, 5], -3),
  preset("Hip-Hop", [5, 4, 1, 3, -1, -1, 1, -1, 2, 3], -3),
  preset("Small Speakers", [-6, -4, -1, 2, 3, 3, 2, 1, 0, -1]),
] as const satisfies readonly Preset[];

export function sameCurve(a: EqualizerCurve, b: EqualizerCurve) {
  return (
    a.preampDb === b.preampDb &&
    a.gainsDb.length === b.gainsDb.length &&
    a.gainsDb.every((gain, band) => gain === b.gainsDb[band])
  );
}

export function isFlat(curve: EqualizerCurve) {
  return sameCurve(curve, FLAT);
}

/** The preset a curve is, if it is one. */
export function presetFor(curve: EqualizerCurve) {
  return PRESETS.find(
    (candidate) =>
      sameCurve(candidate.curve, curve) ||
      sameCurve(
        { ...candidate.curve, preampDb: candidate.earlierPreampDb },
        curve,
      ),
  );
}

export function presetNamed(curve: EqualizerCurve) {
  return presetFor(curve)?.name;
}

/** Whose curve is playing: the song's own, its album's, the global one, or none. */
export type EqualizerSource = "song" | "album" | "global" | "off";

export interface Resolved {
  source: EqualizerSource;
  curve: EqualizerCurve;
}

/**
 * What a song plays with (docs/rewrite.md → Equalizer): its own curve, its
 * album's, or the global one, following Album → Global by default. `album`
 * is null for a song with no album, which then follows Global. Custom with
 * no curve yet is flat.
 */
export function resolveSong({
  album,
  global,
  song,
}: {
  song: SongEqualizer;
  album: AlbumEqualizer | null;
  global: EqualizerCurve;
}) {
  switch (song.mode) {
    case "off":
      return { curve: FLAT, source: "off" } satisfies Resolved;
    case "custom":
      return { curve: song.curve ?? FLAT, source: "song" } satisfies Resolved;
    case "global":
      return { curve: global, source: "global" } satisfies Resolved;
    case "album":
      return album === null
        ? ({ curve: global, source: "global" } satisfies Resolved)
        : resolveAlbum({ album, global });
  }
}

/** What an album's songs that follow it play with. */
export function resolveAlbum({
  album,
  global,
}: {
  album: AlbumEqualizer;
  global: EqualizerCurve;
}) {
  switch (album.mode) {
    case "off":
      return { curve: FLAT, source: "off" } satisfies Resolved;
    case "custom":
      return { curve: album.curve ?? FLAT, source: "album" } satisfies Resolved;
    case "global":
      return { curve: global, source: "global" } satisfies Resolved;
  }
}

/** A band or the preamp, rounded to the half decibel the sliders step in. */
export function roundDb(value: number) {
  return Math.min(LIMIT_DB, Math.max(-LIMIT_DB, Math.round(value * 2) / 2));
}

/** How a value reads above its slider: "+3", "−1.5", "0". */
export function formatDb(value: number) {
  if (value === 0) return "0";
  const magnitude = Math.abs(value);
  const text = Number.isInteger(magnitude)
    ? String(magnitude)
    : magnitude.toFixed(1);
  return value > 0 ? `+${text}` : `−${text}`;
}
