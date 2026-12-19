import type { ReactNode } from "react";
import Animated, { FadeIn } from "react-native-reanimated";

import type { AppleMusicSong } from "./native";
import { EmptyState } from "~/components/empty-state";
import { ScreenScroll } from "~/components/screen-scroll";
import { PlayShuffleRow } from "~/features/library/play-shuffle-buttons";
import { playAppleMusic } from "./playback";

/** A read in flight, failed, or done. */
interface Read {
  isPending: boolean;
  isError: boolean;
}

/**
 * Nothing until the read is done, then `children` fade in; a failed read
 * says so. The screen's title is up the whole time.
 */
export function Loaded({
  read,
  children,
}: {
  read: Read;
  children: ReactNode;
}) {
  if (read.isError) {
    return (
      <ScreenScroll>
        <EmptyState
          icon="exclamationmark.triangle"
          title="Couldn't Open Apple Music"
        />
      </ScreenScroll>
    );
  }
  if (read.isPending) return <ScreenScroll />;
  return (
    <Animated.View className="flex-1" entering={FadeIn.duration(200)}>
      {children}
    </Animated.View>
  );
}

/** Play and Shuffle for a list of Apple Music songs. */
export function PlayAllButtons({
  songs,
}: {
  songs: readonly AppleMusicSong[];
}) {
  return (
    <PlayShuffleRow
      onPlay={() => playAppleMusic(songs, { shuffle: false })}
      onShuffle={() => playAppleMusic(songs, { shuffle: true })}
    />
  );
}
