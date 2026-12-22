import { useSyncExternalStore } from "react";
import { Alert } from "react-native";

import type { ImportState } from "./queue";
import { organizeLibrarySoon } from "~/features/library/organize";
import { announce } from "~/lib/announce";
import { successFeedback } from "~/lib/haptics";
import { queryClient } from "~/lib/query-client";
import {
  clearImportStaging,
  discardSource,
  importSong,
  readSource,
} from "./pipeline";
import { failureReport, finishedLine } from "./progress";
import {
  getImportState,
  installImportQueue,
  subscribeImportState,
} from "./queue";
import { recordFinishedImport } from "./review";

export type { ImportState } from "./queue";

/** The app's one import queue (`queue.ts`), joined to the rest of the app. */
installImportQueue({
  add: async (source, read) => {
    const songId = await importSong(source, read);
    try {
      source.onImported?.(songId);
    } catch {
      // The song is in; what it was also for (a playlist) never fails it.
    }
    return songId;
  },
  clearStaging: clearImportStaging,
  discard: discardSource,
  onFinished: ({ appeared, failed, imported, isImporting, received }) => {
    organizeLibrarySoon();
    // The capsule's "12 Songs Imported", for whoever can't see it.
    announce(finishedLine(imported));
    recordFinishedImport({
      appeared,
      isImporting,
      mayAskForReview: failed === 0,
    });
    if (received > 0) successFeedback();
  },
  read: readSource,
  refreshLibrary: () =>
    queryClient.invalidateQueries({ queryKey: ["library"] }),
  reportFailures: (names) => {
    const report = failureReport(names);
    Alert.alert(report.title, report.message);
  },
});

export { setIncoming } from "./incoming";
export {
  addImportSources,
  getImportState,
  onTransferStart,
  setTransfersOn,
  subscribeImportState,
  uploadFailed,
  uploadReceived,
  uploadStarted,
  uploadsStopped,
} from "./queue";

/**
 * Part of the import state, re-rendering when it changes. `select` returns
 * a primitive or part of the state as it is.
 */
export function useImportState<Selected>(
  select: (current: ImportState) => Selected,
) {
  return useSyncExternalStore(subscribeImportState, () =>
    select(getImportState()),
  );
}
