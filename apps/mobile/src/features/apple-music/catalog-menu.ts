import { Alert } from "react-native";
import { router } from "expo-router";

import type { AppleMusicSong } from "./native";
import type { MenuGroups } from "~/components/menu";
import { setLiked } from "~/features/library/actions";
import { addToQueue, playNext } from "~/features/player/actions";
import { showQueueToast } from "~/features/player/queue-toast-store";
import { playerIdsFor } from "./catalog-songs";
import { saveAppleMusicSongs } from "./sync";

/** A catalog song's cover, for `Artwork`. */
export function catalogArtwork(item: {
  id: string;
  artworkUrl: string | null;
}) {
  return item.artworkUrl === null
    ? null
    : { id: item.id, kind: "file" as const, uri: item.artworkUrl };
}

function couldntSave() {
  Alert.alert("Couldn't Add the Song", "Try again.");
}

/** Saves a catalog song, then does something with its new library id. */
function saveThen(song: AppleMusicSong, then: (songId: number) => void) {
  saveAppleMusicSongs([song]).then(([id]) => {
    if (id !== undefined) then(id);
  }, couldntSave);
}

/** A catalog song's actions: the queue, and saving it in the library. */
export function catalogSongMenu(song: AppleMusicSong) {
  return [
    [
      {
        icon: "text.line.first.and.arrowtriangle.forward",
        key: "next",
        label: "Play Next",
        onPress: () => {
          playNext(playerIdsFor([song]));
          showQueueToast("Playing Next");
        },
      },
      {
        icon: "text.line.last.and.arrowtriangle.forward",
        key: "queue",
        label: "Add to Queue",
        onPress: () => {
          addToQueue(playerIdsFor([song]));
          showQueueToast("Added to Queue");
        },
      },
    ],
    [
      {
        icon: "plus",
        key: "save",
        label: "Add to Library",
        onPress: () => {
          saveThen(song, () => showQueueToast("Added to Library"));
        },
      },
      {
        icon: "text.badge.plus",
        key: "add",
        label: "Add to Playlist…",
        onPress: () => {
          saveThen(song, (id) =>
            router.push({
              params: { songs: String(id) },
              pathname: "/add-to-playlist",
            }),
          );
        },
      },
      {
        icon: "heart",
        key: "like",
        label: "Add to Liked",
        onPress: () => {
          saveThen(song, (id) => setLiked(id, true));
        },
      },
    ],
  ] satisfies MenuGroups;
}
