# @synq/audio

SYNQ's playback engine: an Expo native module (iOS) that owns the queue and
plays it on `AVAudioEngine`, gaplessly or crossfaded. Track changes, the lock screen, Control
Center, headphone buttons, and interruptions all work natively, with no
JavaScript in the loop. JavaScript owns policy: what
to queue, the shuffle order, persistence.

See "Playback" in `docs/rewrite.md` for the plan this implements.

## API

```ts
import * as Audio from "@synq/audio";

type Track = {
  id: string;
  url: string; // absolute file:// URL (an absolute path also works)
  title: string;
  artist: string;
  album?: string;
  albumId?: string; // with trackNumber (and discNumber), keeps an album in order gapless
  trackNumber?: number;
  discNumber?: number;
  artworkUrl?: string; // absolute file:// URL, shown on the lock screen
  durationMs?: number; // used until the file reports its own duration
  equalizer?: Equalizer | null; // applied while it plays; null is flat
};

type Equalizer = { preampDb: number; gainsDb: number[] }; // ten bands, ±12 dB

setQueue(tracks: Track[], options?: { startIndex?: number; positionMs?: number; play?: boolean }): Promise<void>
insert(tracks: Track[], index?: number): Promise<void> // default: the end
remove(indices: number[]): Promise<void>
move(from: number, to: number): Promise<void>
play(): Promise<void>
pause(): Promise<void>
toggle(): Promise<void>
seekTo(positionMs: number): Promise<boolean>
next(): Promise<boolean>
previous(): Promise<boolean>
skipTo(index: number): Promise<boolean>
setRepeatMode(mode: "off" | "all" | "one"): Promise<void>
setEqualizers(updates: { id: string; equalizer: Equalizer | null }[]): Promise<void>
supportsEqualizer: boolean // false in binaries built before the equalizer
EQUALIZER_FREQUENCIES // [32, 64, 125, ..., 16000] Hz
setTransitions({ crossfadeMs: number, gaplessAlbums: boolean }): Promise<void> // 0 is gapless
supportsCrossfade: boolean // false in binaries built before crossfade
MAX_CROSSFADE_MS // 12_000
takeExternalPlay(): string | null // what native code that played (Siri) left for JS, once
getState(): Promise<PlaybackState>
getQueue(): Promise<{ tracks: Track[]; index: number | null }>
addListener(event, listener): { remove(): void }

// React (useSyncExternalStore; no effects)
usePlaybackState(): PlaybackState
useProgress(): { positionMs: number; durationMs: number }

// The system AirPlay button (AVRoutePickerView); give it a size.
<RoutePickerButton color={muted} activeColor={accent} style={{ width: 36, height: 36 }} />
```

All durations and positions are milliseconds. The functions that can be
refused resolve `false` when nothing happened: `next` at the end of the queue
with repeat off (2.5.2 played an error haptic there), `skipTo` with an
invalid index, and `seekTo` with nothing loaded.

```ts
type PlaybackState = {
  status: "idle" | "loading" | "playing" | "paused" | "ended" | "error";
  index: number | null; // the current entry
  trackId: string | null;
  positionMs: number;
  durationMs: number;
  repeatMode: "off" | "all" | "one";
  queueLength: number;
};
```

### Events

| Event      | Payload                             | When                                                                                                                                                            |
| ---------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`    | `PlaybackState`                     | status, index, track, repeat mode, or queue length changed                                                                                                      |
| `progress` | `{ positionMs, durationMs }`        | about twice a second while playing, plus seeks and track changes; **only produced while it has a listener**                                                     |
| `queue`    | `{ length, index }`                 | after any queue change (call `getQueue()` for the tracks)                                                                                                       |
| `external` | none                                | native code (Siri) replaced the queue and started playing; call `takeExternalPlay()`                                                                            |
| `error`    | `{ code, message, trackId, index }` | a file is missing (`file-missing`), can't be decoded (`load-failed`), fails mid-play (`playback-failed`), or the audio session can't activate (`audio-session`) |

## Behavior

- **Gapless, native auto-advance.** The item after the current one is always
  open and waiting. It starts on its own player node at the exact sample where
  the current one ends, on the audio engine's clock, so there is no gap and no
  click. Nothing waits on JavaScript, so this works with the app backgrounded.
  Padding isn't taken on trust: many files don't record theirs (ffmpeg,
  converters), some record it wrong, and a decoded and re-encoded file
  carries its old padding as plain audio. Whatever `AVAudioFile` trims from
  the file's own record, the decoder reads every file's edges when it opens
  it (`EdgeSilence.swift`, a few milliseconds of work) and trims what's left:
  near-silence below -66 dBFS, up to 400 ms an edge, then the codec's smear,
  sound within 30 ms of the edge that is 30 dB under the music beside it.
  Longer silence is the music's and stays, and music that starts or ends
  right at the edge is left exactly as it is.
- **Crossfade.** `setTransitions({ crossfadeMs })` overlaps each track with
  the next by that long (at most half of either track), with equal-power fades
  written into the decoded audio, eased so each track lingers at the ends
  and the swap happens through the middle. The next track takes over (state, Now
  Playing) when it starts fading in. With `gaplessAlbums`, a track followed by
  a later one on its album (`albumId`, then a higher `trackNumber` or a later
  disc, since numbers can skip; any two tracks of the album when numbers are
  missing) joins gaplessly instead. The app turns `gaplessAlbums` off while
  shuffling. Repeat one never crossfades. A change applies to the
  next track change, and to the coming one if its fade hasn't started.
- **Resampling.** The engine runs at the output's sample rate, and files at
  another rate are converted as they're decoded. The converter runs in
  latency mode, so each file's output ends with the filter's full tail; the
  next track overlaps that tail, and the two sum to the pair resampled as one,
  with no click at the join.
- **Pause and resume.** Pausing keeps the position; playing again queues the
  track afresh from there, with an 8 ms ramp in (seeks ramp in too), so it
  resumes even when the system stopped the engine meanwhile. A fade still
  going when paused is cut short. When the output changes (a new route or
  sample rate stops the engine), playback picks up where it was a quarter
  second later, after any pause for a lost output.
- **Repeat.** `off` stops at the end (status `ended`; `play()` restarts the
  last track). `all` wraps. `one` loops the track gaplessly (a fresh item of
  the same file is preloaded); explicit `next` still moves on and wraps.
- **Previous** restarts the track once 3 s have played, or on the first
  entry; otherwise it goes to the previous entry (no wrap), as in 2.5.2.
  `next`, `previous` to another track, and `skipTo` start playback.
- **Queue edits** (`insert`, `remove`, `move`) never interrupt the current
  item; the preloaded item is recomputed. Removing the current entry moves
  to the entry that took its place, keeping the play state.
- **Replacing the queue** keeps the current item playing seamlessly when the
  track at `startIndex` has the same id (shuffle on/off, a new sort). It
  doesn't seek unless `positionMs` is given and keeps the play state unless
  `play` is given. Otherwise the new track loads at `positionMs` and plays
  unless `play: false`.
- **Failures.** A missing file is caught before an item is created; a file
  AVFoundation can't decode fails via the item's status. Either way an
  `error` event is sent and playback moves past it. A failure found while
  preloading is reported then, and the entry is skipped. A failed entry
  isn't retried until the queue is replaced or it's chosen with `skipTo`. If
  nothing can play, the status is `error`.
- **System.** The audio session is `.playback`, activated on play.
  Interruptions pause, and playback resumes when iOS says `shouldResume` and
  it was playing. Losing the output route (`oldDeviceUnavailable`, e.g.
  headphones unplugged) pauses, and the status shows it. A media services
  reset rebuilds the player and reloads the current item where it was,
  paused. Now Playing is updated on item change, play/pause, seek, and
  stalls, never on a timer. Artwork is decoded off the main thread
  (downsampled to 1024 px) and only the current item's is kept. Remote
  play, pause, toggle, next, previous, and change position are handled
  natively; interval skips are disabled.

- **Equalizer.** Each player node runs through its own `AVAudioUnitEQ`: ten
  parametric bands an octave wide and the preamp (`globalGain`); flat or nil
  bypasses it. `globalGain` is the preamp less the curve's headroom: the most
  the bands together boost any frequency (`Equalizer.headroomDb`, from the
  same filters the unit runs), so a boost never pushes a loud master past full
  scale. A track plays on a node of its own, so the playing and coming
  tracks keep their own settings through a gapless change or a crossfade, and
  a change is heard on the next render cycle. `setEqualizers` updates the
  queue's tracks by id and the current and preloaded items at once;
  `setQueue` with the playing track updates its equalizer too.

- **Limiter.** The decks mix into Apple's peak limiter (`AUPeakLimiter`, 10
  ms attack, 60 ms release) before the main mixer. Under full scale it
  changes nothing but delays the output 10 ms; over it (a raised preamp, two
  loud tracks in a crossfade) it turns the peak down instead of clipping.
  Shorter times distort low bass while it limits. A pause, seek, or skip
  clears what it holds, so the cut-off audio isn't heard after it.

## Native callers

The engine is one per app (`PlaybackHub.shared.engine`), shared by the module
and by native code that plays without JavaScript: Siri
(`apps/mobile/modules/synq-siri`) and CarPlay can launch the app in the
background, where React Native hasn't started. For Siri,
`SynqPlayback.playExternally(tracks, startIndex:, positionMs:, repeatMode:, handoff:)`
replaces the queue and plays, keeps `handoff` (a string the engine doesn't
read) for JavaScript's `takeExternalPlay()`, and sends `external` if the module
is attached. `SynqPlayback.resume()` plays what is queued.

## What the app must do

1. Add the plugin to the app config: `plugins: ["@synq/audio"]` (adds
   `UIBackgroundModes: audio`).
2. **Persist the session**: the queue's song ids, `index`, `positionMs`,
   and repeat mode. A `state` event fires on every pause and track change,
   which is when to write. Also write
   `getState()` when the app goes to the background.
3. **Restore on launch** with `setQueue(tracks, { startIndex, positionMs, play: false })`
   and `setRepeatMode(...)`. Nothing plays until the user presses play.
4. **Shuffle** is the app's: compute the order and `setQueue` it with
   `startIndex` at the current track, so it keeps playing.
5. Resolve paths relative to `Documents/` at runtime (the container path
   changes across updates) into absolute `file://` URLs before queueing.
6. Show `error` events (2.5.2 showed "Unable to play …").
7. Subscribe to `progress` (or `useProgress()`) only on screens that show
   the position; the native time observer runs only while there is a
   listener.

## Threading

The engine's state and every engine method are on the main queue; audio
decoding and scheduling are on the renderer's own serial queue:

- JS calls are `AsyncFunction(...).runOnQueue(.main)` and enter the engine
  through `MainActor.assumeIsolated`, which checks the thread at runtime.
  Nothing is a synchronous JS-thread function.
- `Player` (main) mirrors what `Renderer` (its queue) plays and sends it
  commands asynchronously. The renderer's events (an item opened or failed,
  a track change, a seek landed) hop to main before touching state, so they
  are never handled re-entrantly inside a player call, and every handler
  checks it is still about the current item (`slot === current`). A track
  change carries a count, so a command sent before main heard about it is
  ignored and sent again. Only the position is read synchronously
  (`queue.sync`), and the renderer never waits on main.
- Player node callbacks only hop onto the renderer's queue. Decoding runs a
  second and a half ahead, in 8192-frame buffers (the first is 1024, so a
  track change is noticed within about 20 ms).
- Remote command handlers run on the main thread (and `sync` onto it if
  MediaPlayer ever calls from elsewhere). Artwork decodes off main; its
  result is applied on main and dropped if the item changed meanwhile.

The engine compiles in Swift 6 language mode with complete concurrency
checking (`swift build`). Callbacks handed to system frameworks are
`@Sendable` closures, so they're never inferred main-actor isolated and
trapped when called off main.

## Design

```
ios/
  Engine/                 plain Swift (AVFoundation + MediaPlayer), no Expo
    AudioEngine.swift     the engine: queue, transitions, preload, state
    PlaybackQueue.swift   value type: entries with stable keys, next/previous rules
    Transitions.swift     crossfade settings, and which changes stay gapless
    EdgeSilence.swift     padding and smear at a file's edges, found by reading them
    Player.swift          the current and next item, on the main queue
    Renderer.swift        AVAudioEngine, decks (node + EQ), limiter, scheduling and fades
    Decoder.swift         one file as the engine's format, resampled if needed
    Slot.swift            one PlayerItem + its end/failure/status handlers
    NowPlaying.swift      MPNowPlayingInfoCenter + off-main artwork loading
    Equalizer.swift       the setting and its headroom
    RemoteCommands.swift  MPRemoteCommandCenter
    AudioSession.swift    AVAudioSession (iOS only)
    MainThread.swift
  Module/SynqAudioModule.swift   Expo glue: argument conversion, events
  Module/PlaybackHub.swift       the app's one engine, shared with native callers
  Module/SynqPlayback.swift      Siri's queue handoff to JavaScript
  Module/RoutePickerView.swift   the AirPlay button (an Expo view)
  Tests/SynqAudioEngineTests/    XCTest on macOS: real time (muted) and rendered offline
  SynqAudio.podspec
Package.swift             SwiftPM package for Engine/ + tests
src/                      TypeScript API, hooks, snapshot store (+ node tests)
app.plugin.js             UIBackgroundModes: audio
```

- **One engine per process.** `PlaybackHub.shared.engine` is the engine the
  Expo module uses and native callers (CarPlay, `apps/mobile/modules/synq-carplay`, and Siri)
  play through without JavaScript; `observe` gives each its events. It outlives
  React Native, so a JavaScript reload no longer stops playback, and the app
  takes over a queue native started (`restoreSession` in the player).
- **Entries, not tracks.** The queue is a list of entries with stable keys,
  so the same song can appear twice and edits never confuse "which item is
  playing". The engine keeps `currentKey` (the entry playback is on) and at
  most two `Slot`s in the player: `current` and `upcoming`.
- **Preload invariant.** After every change (current item, queue edit,
  repeat mode, a failure),
  `refreshUpcoming()` computes what should follow the current item and
  makes the player's second item exactly that, replacing it if needed.
  When the current item ends, the player has already moved into
  `upcoming` and the engine adopts it. A requested jump to the preloaded
  entry uses `advanceToNextItem()`; any other jump loads a fresh item.
  `Player` keeps `AVQueuePlayer`'s shape, which it replaced: that one
  couldn't join tracks without a gap, or crossfade.
- **End and failure handlers are per item**, and the player's status and
  current item changes arrive on a later turn of the run loop. Status is
  derived from those, not stored. When the player is paused by something
  other than the engine, the engine follows it, so the next toggle plays.
- **Starting at a position** holds playback until the seek lands, so the
  first moments of the track are never heard.

## Development

```sh
pnpm --filter @synq/audio test         # TS store tests (node --test)
pnpm --filter @synq/audio typecheck
cd packages/audio && swift test        # engine tests on macOS: ~50 s
```

`swift test` writes short audio files with `AVAudioFile`. Most suites play
them for real, muted. The gapless, crossfade, and equalizer suites render
offline instead and check the output sample by sample: one tone cut into
tracks (WAV, FLAC, ALAC, AAC; 44.1, 48, and 96 kHz; mono) has to come out as
one unbroken tone, with nothing added, lost, or clicking at a track change.
If the Mac's default output is an external interface that's asleep or wedged,
CoreAudio can block the main thread (`afplay` hangs too). Route the real-time
tests elsewhere:

```sh
SYNQ_AUDIO_TEST_OUTPUT=BuiltInSpeakerDevice swift test
```

`.build/` is gitignored; if Metro ever crawls it, add it to the app's
`resolver.blockList`.
