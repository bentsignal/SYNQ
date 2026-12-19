import { Alert } from "react-native";

import type { PlaybackError } from "@synq/audio";

import { errorFeedback } from "~/lib/haptics";
import { songTitle } from "./songs";
import { getPlayerState } from "./store";

/** Failures this close together are reported in one alert. */
const BATCH_MS = 800;

let pending = new Array<string | undefined>();
/** Native's reason, for a failure that isn't a missing file (Apple Music). */
let reason = reasonOf(undefined);
let timer: ReturnType<typeof setTimeout> | undefined;
/** Each entry (or session problem) is reported once. */
const reported = new Set<string>();

function title(titles: readonly (string | undefined)[]) {
  const [only] = titles;
  if (titles.length > 1) return `Couldn't Play ${titles.length} Songs`;
  return only === undefined ? "Couldn't Play Audio" : `Couldn't Play “${only}”`;
}

function reasonOf(value: string | undefined) {
  return value;
}

function flush() {
  const titles = pending;
  const message = reason ?? "The file is missing or can't be played.";
  pending = [];
  reason = undefined;
  timer = undefined;
  errorFeedback();
  Alert.alert(title(titles), message);
}

/**
 * Native already moved past a song that can't play; this tells the person
 * once, quietly: one alert for a burst of failures (a folder of missing
 * files), and never twice for the same entry.
 */
export function reportPlaybackError(error: PlaybackError) {
  const key = error.trackId ?? error.code;
  if (reported.has(key)) return;
  reported.add(key);
  const entry = getPlayerState().queue.entries.find(
    (item) => item.key === error.trackId,
  );
  pending.push(entry === undefined ? undefined : songTitle(entry.songId));
  if (error.code !== "file-missing" && error.message !== "") {
    reason ??= error.message;
  }
  timer ??= setTimeout(flush, BATCH_MS);
}
