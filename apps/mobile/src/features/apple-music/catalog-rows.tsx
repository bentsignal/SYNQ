import { Alert, Text, View } from "react-native";
import { router } from "expo-router";

import type { AppleMusicSong } from "./native";
import type { MenuGroups } from "~/components/menu";
import { Artwork } from "~/components/artwork";
import { menuActionByKey } from "~/components/menu";
import { NativeRow } from "~/components/native-row";
import { setLiked } from "~/features/library/actions";
import { SONG_ROW_HEIGHT } from "~/features/library/song-row";
import { addToQueue, playNext } from "~/features/player/actions";
import { usePlayer } from "~/features/player/hooks";
import { showQueueToast } from "~/features/player/queue-toast-store";
import { isPlaying } from "~/features/player/store";
import { cn } from "~/lib/cn";
import { knownPlayerId, playerIdsFor } from "./catalog-songs";
import { saveAppleMusicSongs } from "./sync";

const ARTWORK_SIZE = 48;
const LEADING = 16;
const GAP = 12;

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

/**
 * An Apple Music song in search, laid out like a library song row: its
 * cover, title over `artist · album`, and its menu. A tap plays it.
 */
export function CatalogSongRow({
  song,
  onPress,
}: {
  song: AppleMusicSong;
  onPress: () => void;
}) {
  // Read in the selector: the song gets its player id when it's played.
  const nowPlaying = usePlayer((state) => {
    const current = state.current?.songId;
    if (current === undefined || current !== knownPlayerId(song.id)) {
      return null;
    }
    return isPlaying(state.status) ? "playing" : "paused";
  });
  const detail = [song.artist, song.album].filter(Boolean).join(" · ");
  const menu = catalogSongMenu(song);
  return (
    <NativeRow
      height={SONG_ROW_HEIGHT}
      label={`${song.title}, ${detail}, Apple Music`}
      menu={menu}
      separatorInset={LEADING + ARTWORK_SIZE + GAP}
      swipe={{ right: menuActionByKey(menu, "queue") }}
      onPress={onPress}
    >
      <View style={{ width: LEADING }} />
      <Artwork
        artwork={catalogArtwork({ artworkUrl: song.artworkUrl, id: song.id })}
        placeholder="song"
        size={ARTWORK_SIZE}
      />
      <View className="flex-1 justify-center" style={{ marginLeft: GAP }}>
        <Text
          numberOfLines={1}
          className={cn(
            "text-body",
            nowPlaying === null ? "text-foreground" : "text-accent",
          )}
        >
          {song.title}
        </Text>
        <Text numberOfLines={1} className="text-subhead text-muted">
          {detail}
        </Text>
      </View>
    </NativeRow>
  );
}
