import { Text, View } from "react-native";

import type { AppleMusicSong } from "./native";
import type { ArtworkPlaceholder } from "~/components/artwork";
import type { MenuAction, MenuGroups } from "~/components/menu";
import { Artwork } from "~/components/artwork";
import { NativeRow } from "~/components/native-row";
import { CollectionRow } from "~/features/library/collection-row";
import {
  PlayingMark,
  SONG_ARTWORK_SIZE,
  SONG_ROW_GAP,
  SONG_ROW_HEIGHT,
  SONG_ROW_LEADING,
  TRACK_WIDTH,
} from "~/features/library/song-row";
import { showQueueToast } from "~/features/player/queue-toast-store";
import { isPlaying } from "~/features/player/store";
import { cn } from "~/lib/cn";
import { useAppleMusicArtwork } from "./library";
import {
  cueAppleMusic,
  currentAppleMusicSong,
  useAppleMusicPlayback,
} from "./playback";

export { SONG_ROW_HEIGHT };

/** Whether this song is the one Apple Music has on: "playing", "paused", or null. */
function useNowPlaying(songId: string) {
  return useAppleMusicPlayback((playback) => {
    if (!playback.active || currentAppleMusicSong(playback)?.id !== songId) {
      return null;
    }
    return isPlaying(playback.status) ? "playing" : "paused";
  });
}

function songMenu(song: AppleMusicSong) {
  const next = {
    icon: "text.line.first.and.arrowtriangle.forward",
    key: "next",
    label: "Play Next",
    onPress: () => {
      cueAppleMusic([song], "next");
      showQueueToast("Playing Next");
    },
  } satisfies MenuAction;
  const last = {
    icon: "text.line.last.and.arrowtriangle.forward",
    key: "queue",
    label: "Add to Queue",
    onPress: () => {
      cueAppleMusic([song], "last");
      showQueueToast("Added to Queue");
    },
  } satisfies MenuAction;
  return { groups: [[next, last]] satisfies MenuGroups, last };
}

/**
 * An Apple Music song in a list, laid out like the library's song rows:
 * artwork (or the track number on album pages), title over `artist · album`,
 * and a menu with Play Next and Add to Queue (a swipe right, too). The song
 * Apple Music has on is in the accent.
 */
export function AppleMusicSongRow({
  song,
  onPress,
  track,
  subtitle,
}: {
  song: AppleMusicSong;
  onPress: () => void;
  /** Album pages: the track number in place of the artwork (null: none). */
  track?: number | null;
  /** Replaces `artist · album` under the title. */
  subtitle?: string;
}) {
  const nowPlaying = useNowPlaying(song.id);
  const current = nowPlaying !== null;
  const playing = nowPlaying === "playing";
  const detail = subtitle ?? songDetail(song);
  const menu = songMenu(song);
  const textInset = SONG_ROW_LEADING + leadingWidth(track) + SONG_ROW_GAP;
  return (
    <NativeRow
      height={SONG_ROW_HEIGHT}
      label={detail === "" ? song.title : `${song.title}, ${detail}`}
      menu={menu.groups}
      separatorInset={textInset}
      swipe={{ right: menu.last }}
      onPress={onPress}
    >
      <View style={{ width: SONG_ROW_LEADING }} />
      <Leading
        artworkId={song.artworkId}
        track={track}
        nowPlaying={nowPlaying}
      />
      <View
        className="flex-1 justify-center"
        style={{ marginLeft: SONG_ROW_GAP }}
      >
        <View className="flex-row items-center gap-1.5">
          {current && track === undefined && <PlayingMark playing={playing} />}
          <Text
            numberOfLines={1}
            className={cn(
              "text-body flex-shrink",
              current ? "text-accent" : "text-foreground",
            )}
          >
            {song.title}
          </Text>
        </View>
        {detail !== "" && (
          <Text numberOfLines={1} className="text-subhead text-muted">
            {detail}
          </Text>
        )}
      </View>
    </NativeRow>
  );
}

/** `artist · album`, or the artist alone. */
function songDetail(song: AppleMusicSong) {
  return song.album === "" ? song.artist : `${song.artist} · ${song.album}`;
}

function leadingWidth(track: number | null | undefined) {
  return track === undefined ? SONG_ARTWORK_SIZE : TRACK_WIDTH;
}

/** The artwork, or on album pages the track number (the waveform while it's on). */
function Leading({
  artworkId,
  track,
  nowPlaying,
}: {
  artworkId: string | null;
  track: number | null | undefined;
  nowPlaying: "playing" | "paused" | null;
}) {
  if (track === undefined) return <SongArtwork artworkId={artworkId} />;
  return (
    <View className="items-center" style={{ width: TRACK_WIDTH }}>
      {nowPlaying === null ? (
        <Text className="text-body text-muted tabular-nums">{track ?? ""}</Text>
      ) : (
        <PlayingMark playing={nowPlaying === "playing"} />
      )}
    </View>
  );
}

function SongArtwork({ artworkId }: { artworkId: string | null }) {
  const artwork = useAppleMusicArtwork(artworkId, SONG_ARTWORK_SIZE);
  return (
    <Artwork artwork={artwork} placeholder="song" size={SONG_ARTWORK_SIZE} />
  );
}

/** An Apple Music playlist, album, or artist in a list, like the library's. */
export function AppleMusicCollectionRow({
  artworkId,
  placeholder,
  name,
  detail,
  onPress,
}: {
  artworkId: string | null;
  placeholder: ArtworkPlaceholder;
  name: string;
  detail?: string;
  onPress: () => void;
}) {
  const artwork = useAppleMusicArtwork(artworkId, 56);
  return (
    <CollectionRow
      artwork={artwork}
      placeholder={placeholder}
      name={name}
      detail={detail}
      onPress={onPress}
    />
  );
}

/** A cover from the Apple Music library at any size. */
export function AppleMusicArtwork({
  artworkId,
  placeholder,
  size,
}: {
  artworkId: string | null;
  placeholder: ArtworkPlaceholder;
  size: number;
}) {
  const artwork = useAppleMusicArtwork(artworkId, size);
  return <Artwork artwork={artwork} placeholder={placeholder} size={size} />;
}
