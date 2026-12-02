import { Alert } from "react-native";

import type { AlbumEqualizer, EqualizerCurve, SongEqualizer } from "@synq/db";
import { setAlbumEqualizer, setSongEqualizer } from "@synq/db";

import { writeLibrary } from "~/features/library/queries";
import { refreshEqualizerChoices, setEqualizerPreview } from "./choices";
import { setGlobalEqualizer } from "./global";

function failed() {
  Alert.alert("Couldn't Save Equalizer", "Please try again.");
}

/**
 * Saves a choice and drops the preview that played it. The write is local
 * and synchronous, and the choices are read again before the preview goes,
 * so the player never falls back to the old curve in between.
 */
function save(write: () => void) {
  try {
    write();
    refreshEqualizerChoices();
  } catch {
    failed();
  }
  setEqualizerPreview(null);
}

export function saveSongEqualizer(songId: number, setting: SongEqualizer) {
  save(() => writeLibrary((db) => setSongEqualizer(db, songId, setting)));
}

export function saveAlbumEqualizer(albumId: number, setting: AlbumEqualizer) {
  save(() => writeLibrary((db) => setAlbumEqualizer(db, albumId, setting)));
}

export function saveGlobalCurve(curve: EqualizerCurve) {
  save(() => setGlobalEqualizer({ curve }));
}
