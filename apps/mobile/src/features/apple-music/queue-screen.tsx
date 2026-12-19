import { View } from "react-native";

import { ScreenList } from "~/components/screen-list";
import { Transport } from "~/features/player/player-controls";
import { QueueToolbar, SectionTitle } from "~/features/player/queue-parts";
import {
  clearAppleMusicUpNext,
  currentAppleMusicSong,
  playAppleMusicIndex,
  useAppleMusicPlayback,
} from "./playback";
import { AppleMusicSongRow, SONG_ROW_HEIGHT } from "./rows";

/**
 * The queue while Apple Music is in charge: the transport, the song on, and
 * Up Next, where a tap plays a song. Shuffle, repeat, and Clear are in the
 * toolbar, as for the library's queue.
 */
export function AppleMusicQueue() {
  const queue = useAppleMusicPlayback((playback) => playback.queue);
  const current = useAppleMusicPlayback(currentAppleMusicSong);
  const upNext = queue.songs.slice(queue.index + 1);
  return (
    <>
      <QueueToolbar
        canClear={upNext.length > 0}
        onClear={clearAppleMusicUpNext}
      />
      <ScreenList
        data={upNext}
        keyExtractor={(song, index) => `${song.id}.${index}`}
        getFixedItemSize={() => SONG_ROW_HEIGHT}
        estimatedItemSize={SONG_ROW_HEIGHT}
        ListHeaderComponent={
          <View>
            <View className="pt-1">
              <Transport compact />
            </View>
            {current !== null && (
              <>
                <SectionTitle title="Playing from Apple Music" />
                <AppleMusicSongRow song={current} onPress={() => undefined} />
              </>
            )}
            {upNext.length > 0 && <SectionTitle title="Up Next" />}
          </View>
        }
        renderItem={({ item, index }) => (
          <AppleMusicSongRow
            song={item}
            onPress={() => playAppleMusicIndex(queue.index + 1 + index)}
          />
        )}
      />
    </>
  );
}
