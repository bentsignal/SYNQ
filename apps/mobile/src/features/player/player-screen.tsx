import { Pressable, StatusBar, useWindowDimensions, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useRouter } from "expo-router";

import type { SongListItem } from "@synq/db";

import type { TypeScale } from "~/lib/dynamic-type";
import { useTypeScale } from "~/components/text";
import { typeScale } from "~/lib/dynamic-type";
import { usePlayer } from "./hooks";
import { LikeButton } from "./like-button";
import { MarqueeText } from "./marquee-text";
import { PlayerArtwork } from "./player-artwork";
import { PlayerBackdrop } from "./player-backdrop";
import { PlayerOptions, Transport } from "./player-controls";
import {
  ARTWORK_TOP,
  PLAYER_GAP_MIN,
  PLAYER_GAPS,
  playerArtworkSize,
} from "./player-layout";
import { PlayerTheme } from "./player-theme";
import { Scrubber } from "./scrubber";
import { SongMenuButton } from "./song-menu-button";
import { isPlaying } from "./store";
import { artistLine } from "./tracks";
import { useDismissDrag } from "./use-dismiss-drag";
import { useCurrentSong } from "./use-player-songs";
import { VolumeSlider } from "./volume-slider";

/** The title, artist, and times: the text that grows with the text size. */
function playerTextHeight(scale: TypeScale) {
  return (
    scale.lineHeight("title2") +
    scale.lineHeight("body") +
    scale.lineHeight("caption1")
  );
}
const DEFAULT_TEXT_HEIGHT = playerTextHeight(typeScale(1));

/** One gap between the rows: a share of what the artwork and rows leave. */
function Gap({ share }: { share: number }) {
  return <View style={{ flex: share, minHeight: PLAYER_GAP_MIN }} />;
}

/**
 * The full player (full screen over the app; swipe down or tap the bar to
 * close): the artwork at the top over its own blurred backdrop, and the rest
 * of the screen spread among the song, the timeline, and the controls, roughly
 * half and half. It's dark in light mode too, like Apple Music's.
 */
export function PlayerScreen() {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const textGrowth = playerTextHeight(useTypeScale()) - DEFAULT_TEXT_HEIGHT;
  const entryKey = usePlayer((state) => state.current?.key ?? null);
  const songId = usePlayer((state) => state.current?.songId ?? null);
  const playing = usePlayer((state) => isPlaying(state.status));
  const song = useCurrentSong(songId);
  const artwork = song?.artwork ?? null;
  const router = useRouter();
  const drag = useDismissDrag();
  return (
    <PlayerTheme>
      <StatusBar barStyle="light-content" />
      <GestureDetector gesture={drag.gesture}>
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={() => router.back()}
          className="flex-1 overflow-hidden"
          style={drag.style}
        >
          <PlayerBackdrop artwork={artwork} />
          <View
            className="flex-1 pt-3"
            style={{ marginTop: insets.top, paddingBottom: insets.bottom }}
          >
            <Grabber onPress={() => router.back()} />
            <View className="items-center" style={{ marginTop: ARTWORK_TOP }}>
              <PlayerArtwork
                artwork={artwork}
                playing={playing}
                size={playerArtworkSize(width, height, textGrowth)}
              />
            </View>
            <View className="flex-1 px-8">
              <Gap share={PLAYER_GAPS.artworkToTitle} />
              <SongTitle song={song} entryKey={entryKey} />
              <Gap share={PLAYER_GAPS.titleToScrubber} />
              <Scrubber
                // A new song starts with a fresh scrubber.
                key={entryKey}
                disabled={song === null}
                fallbackDurationMs={song?.durationMs ?? 0}
              />
              <Gap share={PLAYER_GAPS.sliderToTransport} />
              <Transport />
              <Gap share={PLAYER_GAPS.sliderToTransport} />
              <VolumeSlider />
              <Gap share={PLAYER_GAPS.volumeToOptions} />
              <PlayerOptions />
              <Gap share={PLAYER_GAPS.optionsToBottom} />
            </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </PlayerTheme>
  );
}

/**
 * The bar at the top, which closes the player when tapped, as in Apple Music:
 * the way to close it without the swipe down, for VoiceOver ("Close Player,
 * button"), Voice Control ("Tap Close Player"), and Switch Control. VoiceOver's
 * escape gesture closes it too (`onAccessibilityEscape` on the screen).
 */
function Grabber({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close Player"
      hitSlop={GRABBER_SLOP}
      className="self-center"
      onPress={onPress}
    >
      <View className="bg-foreground/30 h-1.5 w-10 rounded-full" />
    </Pressable>
  );
}

/** The bar is 6 pt tall; a finger needs about 44. */
const GRABBER_SLOP = { bottom: 16, left: 12, right: 12, top: 12 };

function SongTitle({
  song,
  entryKey,
}: {
  song: SongListItem | null;
  entryKey: string | null;
}) {
  // Not moving under the queue sheet or behind anything else.
  const focused = useIsFocused();
  const title = song?.title ?? "Not Playing";
  const artist = song === null ? "" : artistLine(song);
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1 gap-0.5">
        <MarqueeText
          // A new song starts from the beginning of both lines.
          key={`title-${entryKey}`}
          text={title}
          active={focused}
          className="text-title-2 text-foreground font-semibold"
        />
        <MarqueeText
          key={`artist-${entryKey}`}
          text={artist}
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
