import { NativeModule, requireOptionalNativeModule } from "expo";

import { queryClient } from "~/lib/query-client";

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- expo's `NativeModule<EventsMap>` needs an index signature, which interfaces lack
type LibraryEvents = {
  /** Native code wrote to the library: a like or a playlist from Siri, Shortcuts, or CarPlay. */
  change: () => void;
};

declare class SynqLibraryModule extends NativeModule<LibraryEvents> {}

// Optional: binaries built before it have no module, and nothing to watch.
const native = requireOptionalNativeModule<SynqLibraryModule>("SynqLibrary");

let watching = false;

/**
 * Siri, Shortcuts, and CarPlay write to the library natively
 * (modules/synq-library), with the app open or not. While it runs, their
 * writes refresh the library's queries, so a like or a new playlist shows
 * right away.
 */
export function watchNativeLibraryChanges() {
  if (native === null || watching) return;
  watching = true;
  native.addListener("change", () => {
    void queryClient.invalidateQueries({ queryKey: ["library"] });
  });
}
