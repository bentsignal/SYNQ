import { requireOptionalNativeModule } from "expo";

interface SynqSiriModule {
  simulate(
    type: string,
    name: string | null,
    artist: string | null,
    shuffle: boolean | null,
    liked: boolean,
  ): Promise<string | null>;
  simulateLike(liked: boolean, song: string | null): Promise<unknown>;
  simulateAdd(playlist: string | null, song: string | null): Promise<unknown>;
  handsFree(action: string, value: string | null): Promise<string>;
}

function siri() {
  const module = requireOptionalNativeModule<SynqSiriModule>("SynqSiri");
  if (module === null) throw new Error("This binary has no SynqSiri module.");
  return module;
}

/** Hermes's debugger can't wait on a promise: results land in `last`. */
const results = { last: asUnknown(undefined) };

function asUnknown(value: unknown) {
  return value;
}

function keep(result: Promise<unknown>) {
  result.then(
    (value: unknown) => {
      results.last = value;
    },
    (error: unknown) => {
      results.last = String(error);
    },
  );
  return result;
}

/**
 * `synqDev.siri` (development builds): sends requests through the same
 * handlers as Siri and Shortcuts (`modules/synq-siri`), without speaking to
 * either. Each result also lands in `synqDev.siri.last`.
 *
 * `scripts/sim.sh eval "synqDev.siri.play('playlist', 'road trip')"`
 * `scripts/sim.sh eval "synqDev.siri.like()"` ("I like this song")
 * `scripts/sim.sh eval "synqDev.siri.add('Road Trip')"` ("Add this to my Road Trip playlist")
 * `scripts/sim.sh eval "synqDev.siri.action('next')"` (an App Intent's work)
 */
export const siriAutomation = {
  get last() {
    return results.last;
  },

  /**
   * "Play …": `type` is song, album, artist, playlist, music, unknown, or
   * resume; resolves the identifier played, or null. `liked` is "my liked
   * songs", which Siri never sends as a name: "in Sync" becomes the name.
   */
  play(
    type: string,
    name?: string,
    options: { artist?: string; shuffle?: boolean; liked?: boolean } = {},
  ) {
    return keep(
      siri().simulate(
        type,
        name ?? null,
        options.artist ?? null,
        options.shuffle ?? null,
        options.liked ?? false,
      ),
    );
  },

  /** "I like this song" (or a song by name); `liked: false` is "I don't like this song". */
  like(liked = true, song?: string) {
    return keep(siri().simulateLike(liked, song ?? null));
  },

  /** "Add this to my <playlist> playlist". */
  add(playlist?: string, song?: string) {
    return keep(siri().simulateAdd(playlist ?? null, song ?? null));
  },

  /** What a Shortcuts action does: like, unlike, add, resume, pause, next, previous, shuffle, liked (`value` "shuffle"), current. */
  action(action: string, value?: string) {
    return keep(siri().handsFree(action, value ?? null));
  },
};
