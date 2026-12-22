import { View } from "react-native";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import type { SongListItem } from "@synq/db";

import type { QueueDragValues } from "./use-queue-drag";
import type { QueueSwipeState } from "./use-queue-swipe";
import { announce } from "~/lib/announce";
import { playEntry, upNextEntry } from "./commands";
import { displacedSlot, settlingRow } from "./queue-layout";
import { QueueHandle, QueueRow, useQueueRowHeight } from "./queue-row";
import { artistLine } from "./tracks";
import { DRAGGING } from "./use-queue-drag";

const SHIFT = { duration: 180 };
const LIFT_SHADOW = "0 6px 18px rgba(0, 0, 0, 0.45)";
/** How far a row's swiped backing takes to show. */
const BACKING_IN = 24;
/** A row's VoiceOver actions, and what VoiceOver says once one has worked. */
const ROW_ACTIONS = [
  { done: "Playing Next", label: "Play Next", name: "playNext" },
  { done: "Added to Queue", label: "Add to Queue", name: "addToQueue" },
  { done: "Moved Up", label: "Move Up", name: "moveUp" },
  { done: "Moved Down", label: "Move Down", name: "moveDown" },
  { done: "Removed from Queue", label: "Delete", name: "delete" },
] as const;

export type RowAction = (typeof ROW_ACTIONS)[number]["name"];

/** A row of Up Next, placed by the UI thread. Rows are recycled. */
export function UpNextRow({
  entryKey: key,
  song,
  values: {
    autoScrolling,
    floating,
    from,
    hover,
    movedKey,
    orderProgress,
    phase,
    positions,
    previousPositions,
  },
  swipe,
  onAction,
}: {
  entryKey: string;
  song: SongListItem;
  values: QueueDragValues;
  swipe: QueueSwipeState;
  /**
   * The list's one handler, which looks the entry up when it acts, and says
   * whether it changed anything.
   */
  onAction: (key: string, action: RowAction) => boolean;
}) {
  function onPlay() {
    // A row that just left Up Next (it's playing now) does nothing.
    if (upNextEntry(key) !== undefined) playEntry(key);
  }
  const rowHeight = useQueueRowHeight();
  /** The rest of a slide into this row's slot during a drag; 0 at rest. */
  const slide = useSharedValue(0);

  useAnimatedReaction(
    () => {
      const base = positions.get()[key];
      return base === undefined
        ? -1
        : displacedSlot(base, from.get(), hover.get());
    },
    (slot, previous) => {
      if (previous === null || previous === -1 || slot === -1) return;
      const moved = previous - slot;
      // A row closing a gap under the drag slides; a recycled row is just in
      // place, and so is one the list is scrolling past too fast to watch.
      const dragged = positions.get()[key] === from.get();
      if (
        phase.get() !== DRAGGING ||
        Math.abs(moved) !== 1 ||
        dragged ||
        autoScrolling.get()
      ) {
        slide.set(0);
      } else {
        slide.set(moved * rowHeight);
        slide.set(withTiming(0, SHIFT));
      }
    },
    [key, rowHeight],
  );

  const style = useAnimatedStyle(() => {
    const base = positions.get()[key];
    const slot =
      base === undefined ? 0 : displacedSlot(base, from.get(), hover.get());
    const lifted = floating.get() && base === from.get();
    const moved = movedKey.get();
    const settling = settlingRow({
      anyMoved: moved !== null,
      isMoved: key === moved,
      previous: previousPositions.get()[key],
      progress: orderProgress.get(),
      slot,
    });
    return {
      opacity: base === undefined || lifted ? 0 : settling.opacity,
      transform: [
        { translateY: settling.slot * rowHeight + slide.get() },
        { translateX: base === swipe.index.get() ? swipe.x.get() : 0 },
      ],
    };
  }, [key, rowHeight]);

  return (
    <Animated.View
      className="absolute inset-x-0 top-0 flex-row"
      style={[{ height: rowHeight }, style]}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${song.title}, ${artistLine(song)}`}
        accessibilityActions={ROW_ACTIONS}
        onAccessibilityTap={onPlay}
        onAccessibilityAction={(event) => {
          const action = ROW_ACTIONS.find(
            ({ name }) => name === event.nativeEvent.actionName,
          );
          if (action !== undefined && onAction(key, action.name))
            announce(action.done);
        }}
        className="flex-1"
      >
        <QueueRow song={song} />
      </View>
      <QueueHandle />
    </Animated.View>
  );
}

/**
 * Under the rows: the swiped row's rounded backing, as iOS 27 gives a swiped
 * table row, and the touched row's highlight. One of each for the whole list,
 * since only one row is ever swiped or touched, so a row mounts with nothing
 * extra.
 */
export function RowUnderlays({
  swipe: { highlight, index, pressIndex, x },
}: {
  swipe: QueueSwipeState;
}) {
  const rowHeight = useQueueRowHeight();
  const backing = useAnimatedStyle(() => {
    const row = index.get();
    return {
      opacity: row === -1 ? 0 : Math.min(Math.abs(x.get()) / BACKING_IN, 1),
      transform: [
        { translateY: Math.max(row, 0) * rowHeight },
        { translateX: x.get() },
      ],
    };
  });
  const highlighted = useAnimatedStyle(() => {
    const row = pressIndex.get();
    return {
      opacity: row === -1 ? 0 : highlight.get(),
      transform: [{ translateY: Math.max(row, 0) * rowHeight }],
    };
  });
  return (
    <>
      <Animated.View
        pointerEvents="none"
        className="bg-fill absolute inset-x-0 top-0"
        style={[{ borderRadius: rowHeight / 2, height: rowHeight }, backing]}
      />
      <Animated.View
        pointerEvents="none"
        className="bg-fill absolute inset-x-0 top-0"
        style={[{ height: rowHeight }, highlighted]}
      />
    </>
  );
}

/** The dragged row, above the list, so it can outlive its recycled row. */
export function FloatingRow({
  song,
  pickup,
  values: { floatY, floating, from, lift },
}: {
  song: SongListItem | undefined;
  /** Which pick-up this is: each mounts the row afresh. */
  pickup: number | undefined;
  values: QueueDragValues;
}) {
  const rowHeight = useQueueRowHeight();
  const style = useAnimatedStyle(() => ({
    // A quick tap can let go before this has even mounted.
    opacity: floating.get() && from.get() !== -1 ? 1 : 0,
    transform: [{ translateY: floatY.get() }, { scale: lift.get() }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      className="bg-background-elevated-2 absolute inset-x-0 top-0"
      style={[{ boxShadow: LIFT_SHADOW, height: rowHeight }, style]}
    >
      {song !== undefined && (
        // Once this has mounted, its row can hide under it.
        <View
          key={pickup}
          className="flex-row"
          onLayout={() => floating.set(true)}
        >
          <View className="flex-1">
            <QueueRow song={song} />
          </View>
          <QueueHandle />
        </View>
      )}
    </Animated.View>
  );
}
