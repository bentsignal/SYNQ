import { Text, View } from "react-native";

import type { AppleMusicSong } from "./native";
import { Artwork } from "~/components/artwork";
import { menuActionByKey } from "~/components/menu";
import { NativeRow } from "~/components/native-row";
import { SONG_ROW_HEIGHT } from "~/features/library/song-row";
import { usePlayer } from "~/features/player/hooks";
import { isPlaying } from "~/features/player/store";
import { cn } from "~/lib/cn";
import { catalogArtwork, catalogSongMenu } from "./catalog-menu";
import { knownPlayerId } from "./catalog-songs";

const ARTWORK_SIZE = 48;
const LEADING = 16;
const GAP = 12;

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
