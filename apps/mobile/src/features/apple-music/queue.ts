/**
 * The Apple Music queue as JavaScript keeps it: pure functions, so node tests
 * cover them. Native plays the same songs in the same order; JavaScript does
 * the shuffling, as for the library's queue, so it always knows the order.
 */

/** What the queue needs of a song. */
export interface QueueSong {
  readonly id: string;
}

export interface AppleMusicQueue<Song extends QueueSong = QueueSong> {
  readonly songs: readonly Song[];
  /** The song playing, or -1 for an empty queue. */
  readonly index: number;
  /** While shuffled: the order before, so turning shuffle off restores it. */
  readonly original: readonly Song[] | null;
}

/** Types a queue built from parts. */
function queueOf<Song extends QueueSong>(queue: AppleMusicQueue<Song>) {
  return queue;
}

export const EMPTY_APPLE_MUSIC_QUEUE = {
  index: -1,
  original: null,
  songs: [],
} satisfies AppleMusicQueue;

/** Fisher–Yates; `random` returns [0, 1) like `Math.random`. */
function shuffled<T>(items: readonly T[], random: () => number) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a === undefined || b === undefined) continue;
    result[i] = b;
    result[j] = a;
  }
  return result;
}

function clamp(index: number, length: number) {
  return Math.min(Math.max(index, 0), Math.max(length - 1, 0));
}

/**
 * A new queue of `songs` in the order shown, from `startIndex`. Shuffled, the
 * chosen song comes first (a random one when `startIndex` is null) and the
 * rest follow in random order.
 */
export function buildQueue<Song extends QueueSong>(
  songs: readonly Song[],
  {
    startIndex,
    shuffle,
    random = Math.random,
  }: { startIndex: number | null; shuffle: boolean; random?: () => number },
) {
  if (songs.length === 0) {
    return queueOf<Song>({ index: -1, original: null, songs: [] });
  }
  if (!shuffle) {
    return queueOf({
      index: clamp(startIndex ?? 0, songs.length),
      original: null,
      songs,
    });
  }
  if (startIndex === null) {
    return queueOf({
      index: 0,
      original: songs,
      songs: shuffled(songs, random),
    });
  }
  const start = clamp(startIndex, songs.length);
  const chosen = songs[start];
  const rest = shuffled(
    songs.filter((_, index) => index !== start),
    random,
  );
  return queueOf({
    index: 0,
    original: songs,
    songs: chosen === undefined ? rest : [chosen, ...rest],
  });
}

/** Shuffle on: the song playing first, everything else after it in random order. */
export function shuffleQueue<Song extends QueueSong>(
  queue: AppleMusicQueue<Song>,
  random = Math.random,
) {
  const current = queue.songs[queue.index];
  if (current === undefined) return queue;
  const rest = queue.songs.filter((_, index) => index !== queue.index);
  return queueOf({
    index: 0,
    original: queue.songs,
    songs: [current, ...shuffled(rest, random)],
  });
}

/** Shuffle off: the order from before, around the song playing. */
export function unshuffleQueue<Song extends QueueSong>(
  queue: AppleMusicQueue<Song>,
) {
  const current = queue.songs[queue.index];
  if (queue.original === null || current === undefined) {
    return queueOf({ ...queue, original: null });
  }
  const index = queue.original.indexOf(current);
  return queueOf(
    index === -1
      ? { ...queue, original: null }
      : { index, original: null, songs: queue.original },
  );
}

/**
 * Adds songs right after the song playing ("next") or at the end ("last").
 * A shuffled queue's original order gets them in the same place. Returns
 * where they went: after the entry at `after`.
 */
export function insertSongs<Song extends QueueSong>(
  queue: AppleMusicQueue<Song>,
  added: readonly Song[],
  place: "next" | "last",
) {
  const after = place === "next" ? queue.index : queue.songs.length - 1;
  const songs = [...queue.songs];
  songs.splice(after + 1, 0, ...added);
  let original = queue.original;
  if (original !== null) {
    const current = queue.songs[queue.index];
    const at =
      place === "next" && current !== undefined
        ? original.indexOf(current) + 1
        : original.length;
    const next = [...original];
    next.splice(at, 0, ...added);
    original = next;
  }
  return { after, queue: queueOf({ index: queue.index, original, songs }) };
}

/**
 * Where native's song is in the queue: the current entry if it's that song,
 * else the nearest one after it, else the first. -1 when it isn't there.
 */
export function indexOfSong(queue: AppleMusicQueue, songId: string | null) {
  if (songId === null) return -1;
  if (queue.songs[queue.index]?.id === songId) return queue.index;
  const after = queue.songs.findIndex(
    (song, index) => index > queue.index && song.id === songId,
  );
  return after === -1
    ? queue.songs.findIndex((song) => song.id === songId)
    : after;
}
