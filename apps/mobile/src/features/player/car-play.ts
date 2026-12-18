import { NativeModule, requireOptionalNativeModule } from "expo";

import { queryClient } from "~/lib/query-client";
import { adoptSession } from "./persistence";
import { decodeSession } from "./session";

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- expo's `NativeModule<EventsMap>` needs an index signature, which interfaces lack
type CarPlayEvents = {
  /** CarPlay replaced the queue or its order: the stored session, and native's key for each entry. */
  session: (change: { session: unknown; keys: string[] }) => void;
  /**
   * CarPlay wrote to the library (a like, a play for Recents). Binaries
   * before modules/synq-library send it; newer ones send SynqLibrary's
   * `change` instead (`native-changes.ts`).
   */
  library: () => void;
};

declare class SynqCarPlayModule extends NativeModule<CarPlayEvents> {}

// Optional: binaries built before CarPlay have no module, and nothing to watch.
const native = requireOptionalNativeModule<SynqCarPlayModule>("SynqCarPlay");

/**
 * CarPlay plays and likes natively (modules/synq-carplay), with or without
 * JavaScript. While JavaScript runs, it takes over each queue CarPlay starts
 * and refreshes the library after CarPlay writes to it. Listening also tells
 * native that JavaScript saves the session from here on.
 */
export function watchCarPlay() {
  if (native === null) return;
  native.addListener("session", ({ session, keys }) => {
    const stored = decodeSession(session);
    if (stored !== null) adoptSession(stored, keys);
  });
  native.addListener("library", () => {
    void queryClient.invalidateQueries({ queryKey: ["library"] });
  });
}
