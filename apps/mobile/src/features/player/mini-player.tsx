import { Pressable, View } from "react-native";
import { router, useIsFocused } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";

import type { SongListItem } from "@synq/db";

import type { ArtworkSource } from "~/components/artwork-source";
import { SeamlessArtwork } from "~/components/artwork";
import { useAppleMusicArtwork } from "~/features/apple-music/library";
import {
  currentAppleMusicSong,
  useAppleMusicPlayback,
} from "~/features/apple-music/playback";
import { cn } from "~/lib/cn";
import { skipToNext, skipToPrevious, togglePlayback } from "./commands";
import { usePlayer } from "./hooks";
import { IconButton } from "./icon-button";
import { MarqueeText } from "./marquee-text";
import { useAppleMusicShowing, usePlayingNow } from "./now-showing";
import { isPlaying } from "./store";
import { artistLine } from "./tracks";
import { useCurrentSong } from "./use-player-songs";

const CONTROL_SIZE = 20;
/** Only up and down: sideways they'd reach the title and each other. */
const CONTROL_SLOP = { bottom: 6, top: 6 };

/** What the accessory shows. */
interface Shown {
  artwork: ArtworkSource | null;
  empty: boolean;
  subtitle: string | null;
  title: string;
}

/**
 * The tab bar's bottom accessory: what's playing, with previous, play/pause,
 * and next; a tap opens the player. Inline (the tab bar minimized while
 * scrolling) there's less room, so it drops the artist line and previous.
 * It shows whichever player is in charge: the library's or Apple Music's.
 */
export function MiniPlayer() {
  return useAppleMusicShowing() ? (
    <AppleMusicMiniPlayer />
  ) : (
    <LibraryMiniPlayer />
  );
}

function LibraryMiniPlayer() {
  const entryKey = usePlayer((state) => state.current?.key ?? null);
  const songId = usePlayer((state) => state.current?.songId ?? null);
  const playing = usePlayer((state) => isPlaying(state.status));
  return (
    <MiniPlayerView
      entryKey={entryKey}
      playing={playing}
      shown={describe(useCurrentSong(songId))}
    />
  );
}

function AppleMusicMiniPlayer() {
  const song = useAppleMusicPlayback(currentAppleMusicSong);
  const index = useAppleMusicPlayback((playback) => playback.queue.index);
  const playing = usePlayingNow();
  const artwork = useAppleMusicArtwork(song?.artworkId ?? null, 32);
  return (
    <MiniPlayerView
      entryKey={song === null ? null : `${song.id}.${index}`}
      playing={playing}
      shown={
        song === null
          ? NOT_PLAYING
          : {
              artwork,
              empty: false,
              subtitle: song.artist,
              title: song.title,
            }
      }
    />
  );
}

function MiniPlayerView({
  entryKey,
  playing,
  shown,
}: {
  entryKey: string | null;
  playing: boolean;
  shown: Shown;
}) {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  // Covered by the player or the queue: nothing to see, so nothing moves.
  const focused = useIsFocused();
  return (
    <View className="flex-1 flex-row items-center pr-2 pl-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          shown.empty ? shown.title : `${shown.title}, open player`
        }
        className="flex-1 flex-row items-center gap-3 self-stretch pr-1 active:opacity-70"
        disabled={shown.empty}
        onPress={() => router.push("/player")}
      >
        <SeamlessArtwork artwork={shown.artwork} placeholder="song" size={32} />
        <View className="flex-1">
          <MarqueeText
            key={`title-${entryKey}`}
            text={shown.title}
            active={focused && !shown.empty}
            className={cn(
              "text-footnote",
              shown.empty ? "text-muted" : "text-foreground font-semibold",
            )}
          />
          {placement === "regular" && shown.subtitle !== null && (
            <MarqueeText
              key={`artist-${entryKey}`}
              text={shown.subtitle}
              active={focused}
              className="text-caption text-muted"
            />
          )}
        </View>
      </Pressable>
      {placement === "regular" && (
        <IconButton
          label="Previous"
          symbol="backward.fill"
          size={CONTROL_SIZE}
          hitSlop={CONTROL_SLOP}
          disabled={shown.empty}
          onPress={skipToPrevious}
        />
      )}
      <IconButton
        label={playing ? "Pause" : "Play"}
        symbol={playing ? "pause.fill" : "play.fill"}
        size={CONTROL_SIZE}
        hitSlop={CONTROL_SLOP}
        disabled={shown.empty}
        onPress={togglePlayback}
      />
      <IconButton
        label="Next"
        symbol="forward.fill"
        size={CONTROL_SIZE}
        hitSlop={CONTROL_SLOP}
        disabled={shown.empty}
        onPress={skipToNext}
      />
    </View>
  );
}

const NOT_PLAYING = {
  artwork: null,
  empty: true,
  subtitle: null,
  title: "Not Playing",
} satisfies Shown;

/** What the accessory shows: the song, or Not Playing. */
function describe(song: SongListItem | null) {
  if (song === null) return NOT_PLAYING;
  return {
    artwork: song.artwork,
    empty: false,
    subtitle: artistLine(song),
    title: song.title,
  } satisfies Shown;
}
