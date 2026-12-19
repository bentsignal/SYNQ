import { View } from "react-native";

import { AppleMusicQueue } from "~/features/apple-music/queue-screen";
import { usePlayer } from "./hooks";
import { useAppleMusicShowing } from "./now-showing";
import { Transport } from "./player-controls";
import { QueueList } from "./queue-list";
import { currentIndex } from "./queue-model";
import { QueueToolbar, SectionTitle } from "./queue-parts";
import { QueueRow } from "./queue-row";
import { useSourceName } from "./source-name";
import { usePlayerSongs } from "./use-player-songs";

/**
 * The queue (a form sheet over the player): previous, play/pause, and next,
 * what it's playing from, the current song, then Up Next: drag a handle to reorder, swipe to remove,
 * tap to play. The toolbar toggles shuffle and repeat and clears Up Next.
 */
export function QueueScreen() {
  return useAppleMusicShowing() ? <AppleMusicQueue /> : <LibraryQueue />;
}

function LibraryQueue() {
  const queue = usePlayer((state) => state.queue);
  const source = usePlayer((state) => state.source);
  const songs = usePlayerSongs((all) => all);
  const sourceName = useSourceName(source);
  const index = currentIndex(queue);
  const current = queue.entries[index];
  const currentSong =
    current === undefined ? undefined : songs.get(current.songId);
  const upNext = queue.entries.slice(index + 1);
  return (
    <>
      <QueueToolbar canClear={upNext.length > 0} />
      <QueueList
        entries={upNext}
        songs={songs}
        header={
          <View>
            <View className="pt-1">
              <Transport compact />
            </View>
            {currentSong !== undefined && (
              <>
                <SectionTitle
                  title={
                    sourceName === null
                      ? "Now Playing"
                      : `Playing from ${sourceName}`
                  }
                />
                <QueueRow song={currentSong} seamless />
              </>
            )}
            {upNext.length > 0 && <SectionTitle title="Up Next" />}
          </View>
        }
      />
    </>
  );
}
