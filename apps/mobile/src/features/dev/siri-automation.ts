import { requireOptionalNativeModule } from "expo";

interface SynqSiriModule {
  simulate(
    type: string,
    name: string | null,
    artist: string | null,
    shuffle: boolean | null,
  ): Promise<string | null>;
}

/**
 * `synqDev.siri` (development builds): sends a request through the same
 * matching and native playback as Siri (`modules/synq-siri`), which a
 * simulator can't talk to. `type` is song, album, artist, playlist, music,
 * unknown, or resume; resolves the identifier played, or null.
 *
 * `scripts/sim.sh eval "synqDev.siri.play('playlist', 'road trip')"`
 */
export const siriAutomation = {
  play(
    type: string,
    name?: string,
    options: { artist?: string; shuffle?: boolean } = {},
  ) {
    const siri = requireOptionalNativeModule<SynqSiriModule>("SynqSiri");
    if (siri === null) throw new Error("This binary has no SynqSiri module.");
    return siri.simulate(
      type,
      name ?? null,
      options.artist ?? null,
      options.shuffle ?? null,
    );
  },
};
