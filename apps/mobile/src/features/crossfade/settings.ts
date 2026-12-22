/**
 * Crossfade settings as stored, and what native plays with. Pure, so node
 * tests cover it.
 */
/** The shortest and longest crossfade offered, in seconds. */
export const CROSSFADE_SECONDS = { max: 12, min: 1 } as const;

/**
 * How tracks join, a preference (the kv store, like the equalizer). Off,
 * every track joins the next gaplessly.
 */
export interface CrossfadeSettings {
  readonly enabled: boolean;
  readonly seconds: number;
  /** An album's tracks played in order stay gapless while crossfading. */
  readonly gaplessAlbums: boolean;
}

const DEFAULTS = {
  enabled: false,
  gaplessAlbums: true,
  seconds: 6,
} satisfies CrossfadeSettings;

function booleanOr(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

/** Whole seconds within `CROSSFADE_SECONDS`. */
export function clampSeconds(value: number) {
  if (!Number.isFinite(value)) return DEFAULTS.seconds;
  return Math.min(
    CROSSFADE_SECONDS.max,
    Math.max(CROSSFADE_SECONDS.min, Math.round(value)),
  );
}

function secondsOr(value: unknown, fallback: number) {
  return typeof value === "number" ? clampSeconds(value) : fallback;
}

/** Stored values checked field by field, so a bad value can't crash launch. */
export function crossfadeFrom(stored: unknown) {
  if (typeof stored !== "object" || stored === null) return DEFAULTS;
  return {
    enabled: booleanOr(Reflect.get(stored, "enabled"), DEFAULTS.enabled),
    gaplessAlbums: booleanOr(
      Reflect.get(stored, "gaplessAlbums"),
      DEFAULTS.gaplessAlbums,
    ),
    seconds: secondsOr(Reflect.get(stored, "seconds"), DEFAULTS.seconds),
  } satisfies CrossfadeSettings;
}

/**
 * What native plays with: a crossfade of 0 is gapless. Shuffled, an album's
 * tracks can still land in order by chance, so they crossfade like the rest.
 */
export function transitionsFor(settings: CrossfadeSettings, shuffle: boolean) {
  return {
    crossfadeMs: settings.enabled ? settings.seconds * 1000 : 0,
    gaplessAlbums: settings.gaplessAlbums && !shuffle,
  };
}
