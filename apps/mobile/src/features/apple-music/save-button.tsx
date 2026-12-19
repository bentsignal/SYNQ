import { Alert } from "react-native";

import { songIdsForAppleMusic } from "@synq/db";

import { useLibraryQuery } from "~/features/library/queries";
import { IconButton } from "~/features/player/icon-button";
import { PLAYER_CIRCLE } from "~/features/player/player-layout";
import { catalogSource } from "./catalog-songs";
import { saveAppleMusicSongs } from "./sync";

/**
 * The player's button for an Apple Music song played from search: saves it
 * in SYNQ's library (and Apple Music's, when that's on). It takes the
 * heart's place, since only a saved song can be liked.
 */
export function SaveCatalogSongButton({ songId }: { songId: number }) {
  const source = catalogSource(songId);
  const saved = useLibraryQuery({
    key: ["player", "saved", source?.id ?? null],
    read: (db) =>
      source !== undefined &&
      songIdsForAppleMusic(db, [source.id]).has(source.id),
    reads: ["songs"],
    select: (value) => value,
  });
  return (
    <IconButton
      label={saved ? "In Your Library" : "Add to Library"}
      symbol={saved ? "checkmark" : "plus"}
      size={16}
      box={PLAYER_CIRCLE}
      circle={PLAYER_CIRCLE}
      tint="accent-foreground"
      selected={saved}
      onPress={() => {
        if (saved || source === undefined) return;
        saveAppleMusicSongs([source]).catch(() =>
          Alert.alert("Couldn't Add the Song", "Try again."),
        );
      }}
    />
  );
}
