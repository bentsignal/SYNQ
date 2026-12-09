import type { Href } from "expo-router";
import { DevSettings } from "react-native";
import { router } from "expo-router";

import { exportSongs } from "~/features/export/export";
import { frameReport, startFrames, stopFrames } from "./frames";
import { importCached, importSample } from "./import-sample";
import { playerAutomation } from "./player-automation";
import { seed } from "./seed";
import { siriAutomation } from "./siri-automation";

function isAppPath(path: string): path is Href & string {
  return path.startsWith("/");
}

/**
 * Development and profiling bundles only (`dev-only.ts`): lets `scripts/sim.sh open` move around the app
 * over Metro's debugger connection (scripts/sim-eval.mjs). iOS asks "Open
 * in SYNQ Dev?" before every `simctl openurl`, which scripts cannot answer.
 */
export function installDevAutomation() {
  Object.assign(globalThis, {
    synqDev: {
      open(path: string) {
        if (!path.startsWith("/")) throw new Error(`Not an app path: ${path}`);
        if (isAppPath(path)) router.push(path);
      },
      reload() {
        DevSettings.reload();
      },
      /** `scripts/sim.sh seed`: the dev sample library (see seed.ts). */
      seed,
      /** `scripts/sim.sh frames start` and `stop`: see frames.ts. */
      frames: { report: frameReport, start: startFrames, stop: stopFrames },
      /** A large import without the Files picker: see import-sample.ts. */
      importSample,
      /** Real files through the import queue, and out again: see import-sample.ts. */
      importCached,
      exportSongs,
      /** Playback: see player-automation.ts. */
      player: playerAutomation,
      /** Siri's requests, without Siri: see siri-automation.ts. */
      siri: siriAutomation,
    },
  });
}
