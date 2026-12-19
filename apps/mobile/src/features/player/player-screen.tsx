import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused } from "expo-router";

import type { SongListItem } from "@synq/db";

import type { ArtworkSource } from "~/components/artwork-source";
import type { AppleMusicSong } from "~/features/apple-music/native";
import { useAppleMusicArtwork } from "~/features/apple-music/library";
import {
  currentAppleMusicSong,
  useAppleMusicPlayback,
} from "~/features/apple-music/playback";
import { usePlayer } from "./hooks";
import { LikeButton } from "./like-button";
import { MarqueeText } from "./marquee-text";
import { useAppleMusicShowing, usePlayingNow } from "./now-showing";
import { PlayerArtwork } from "./player-artwork";
import { PlayerBackdrop } from "./player-backdrop";
import { PlayerOptions, Transport } from "./player-controls";
import {
  ARTWORK_TOP,
  PLAYER_GAP_MIN,
  PLAYER_GAPS,
  playerArtworkSize,
} from "./player-layout";
import { AppleMusicScrubber, Scrubber } from "./scrubber";
import { SongMenuButton } from "./song-menu-button";
import { artistLine } from "./tracks";
import { useCurrentSong } from "./use-player-songs";
import { VolumeSlider } from "./volume-slider";

/** One gap between the rows: a share of what the artwork and rows leave. */
function Gap({ share }: { share: number }) {
  return <View style={{ flex: share, minHeight: PLAYER_GAP_MIN }} />;
}

/** What the player shows, from whichever player is in charge. */
interface Showing {
  /** Changes with every new entry, so the title and timeline start fresh. */
  entryKey: string | null;
  artwork: ArtworkSource | null;
  title: string | null;
  artist: string;
  durationMs: number;
  /** A library song: its Like button and menu. */
  song: SongListItem | null;
}

/**
 * The full player (a modal sheet; swipe down to close): the artwork at the top
 * over its own blurred backdrop, and the rest of the sheet spread among the
 * song, the timeline, and the controls, roughly half and half. It shows the
 * library's player, or Apple Music's while that's in charge.
 */
export function PlayerScreen() {
  return useAppleMusicShowing() ? <AppleMusicPlayer /> : <LibraryPlayer />;
}

function LibraryPlayer() {
  const entryKey = usePlayer((state) => state.current?.key ?? null);
  const songId = usePlayer((state) => state.current?.songId ?? null);
  const song = useCurrentSong(songId);
  return (
    <PlayerView
      showing={{
        artist: song === null ? "" : artistLine(song),
        artwork: song?.artwork ?? null,
        durationMs: song?.durationMs ?? 0,
        entryKey,
        song,
        title: song?.title ?? null,
      }}
      scrubber={
        <Scrubber
          // A new song starts with a fresh scrubber.
          key={entryKey}
          disabled={song === null}
          fallbackDurationMs={song?.durationMs ?? 0}
        />
      }
    />
  );
}

function AppleMusicPlayer() {
  const song = useAppleMusicPlayback(currentAppleMusicSong);
  const index = useAppleMusicPlayback((playback) => playback.queue.index);
  const artwork = useAppleMusicArtwork(song?.artworkId ?? null, 320);
  const showing = appleMusicShowing(song, index, artwork);
  return (
    <PlayerView
      showing={showing}
      scrubber={
        <AppleMusicScrubber
          key={showing.entryKey}
          disabled={song === null}
          fallbackDurationMs={showing.durationMs}
        />
      }
    />
  );
}

function appleMusicShowing(
  song: AppleMusicSong | null,
  index: number,
  artwork: ArtworkSource | null,
) {
  if (song === null) {
    return {
      artist: "",
      artwork: null,
      durationMs: 0,
      entryKey: null,
      song: null,
      title: null,
    } satisfies Showing;
  }
  return {
    artist: song.artist,
    artwork,
    durationMs: song.durationMs,
    entryKey: `${song.id}.${index}`,
    song: null,
    title: song.title,
  } satisfies Showing;
}

function PlayerView({
  showing,
  scrubber,
}: {
  showing: Showing;
  scrubber: ReactNode;
}) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const playing = usePlayingNow();
  return (
    <View className="flex-1">
      <PlayerBackdrop artwork={showing.artwork} />
      <View className="flex-1 pt-3" style={{ paddingBottom: insets.bottom }}>
        <View className="h-1.5 w-10 self-center rounded-full bg-white/30" />
        <View className="items-center" style={{ marginTop: ARTWORK_TOP }}>
          <PlayerArtwork
            artwork={showing.artwork}
            playing={playing}
            size={playerArtworkSize(width, height)}
          />
        </View>
        <View className="flex-1 px-8">
          <Gap share={PLAYER_GAPS.artworkToTitle} />
          <SongTitle showing={showing} />
          <Gap share={PLAYER_GAPS.titleToScrubber} />
          {scrubber}
          <Gap share={PLAYER_GAPS.sliderToTransport} />
          <Transport />
          <Gap share={PLAYER_GAPS.sliderToTransport} />
          <VolumeSlider />
          <Gap share={PLAYER_GAPS.volumeToOptions} />
          <PlayerOptions />
          <Gap share={PLAYER_GAPS.optionsToBottom} />
        </View>
      </View>
    </View>
  );
}

function SongTitle({ showing }: { showing: Showing }) {
  // Not moving under the queue sheet or behind anything else.
  const focused = useIsFocused();
  const { entryKey, song } = showing;
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1 gap-0.5">
        <MarqueeText
          // A new song starts from the beginning of both lines.
          key={`title-${entryKey}`}
          text={showing.title ?? "Not Playing"}
          active={focused}
          className="text-title-2 text-foreground font-semibold"
        />
        <MarqueeText
          key={`artist-${entryKey}`}
          text={showing.artist}
          active={focused}
          className="text-body text-muted"
        />
      </View>
      {song !== null && (
        <>
          <LikeButton songId={song.id} />
          <SongMenuButton song={song} />
        </>
      )}
    </View>
  );
}
