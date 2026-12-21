# CarPlay

SYNQ as a CarPlay audio app: tabs for Songs (all of them, newest first),
Playlists (Liked Songs first), Artists, and Albums. Four tabs, the most an
audio app can count on. Each list opens its songs, with a Shuffle row first;
a tap plays the list from that song. Now Playing adds Like, Shuffle, and
Repeat, and Up Next lists the songs after the one playing.

Shuffle and Repeat show on as selected buttons. CarPlay's pressed look is its
selected look, and it drops it as the finger lifts, a frame or two before the
new buttons land, so a button turning on shows off for that long. Filled icons
for on avoid it, but Shawn found them too small; CarPlay's own Shuffle and
Repeat buttons left a 200 ms gap; setting `isSelected` on a shown button does
nothing; and the pressed look can't be changed. A car shows only
so many rows (`CPListTemplate.maximumItemCount`), so a long Songs list stops
there, but Shuffle and a tap still play every song.

## Like on the lock screen

The module also registers `MPRemoteCommandCenter.likeCommand` at launch
(`NowPlayingLike.swift`), for the system's Now Playing controls on the lock
screen and in Control Center. It likes and unlikes the song playing through
`CarPlayPlayer.toggleLike`, so it writes as CarPlay does and JavaScript
refreshes the same way. Its on state (`isActive`) is reread when the song
changes, when the app leaves the foreground (a like made in the app), and
after any like written here (`LibraryReader.likedChanged`, which CarPlay's
heart follows too). It stays off while nothing plays and before Liked Songs
exists. Nothing in JavaScript calls it, so binaries without it lose only
the button.

## Without JavaScript

CarPlay often launches the app in the background with the phone locked, and
React Native starts only when the phone's window scene connects. So the
CarPlay scene (`CarPlaySceneDelegate`, registered by
`plugins/with-carplay.cjs`) never touches JavaScript:

- `LibraryReader.swift` reads `Documents/SQLite/library.db` with SQLite,
  opening it per call (a backup restore replaces the file). It uses
  expo-sqlite's copy of SQLite (`import ExpoSQLite`, `exsqlite3_*`), never
  the system's: two copies in one process don't see each other's locks, and
  each native close checkpointed the WAL under JavaScript's open connection,
  which then read stale, mixed pages until the app restarted. Its one write is
  a like, made as `setSongLiked` makes it, plus `last_played_at` for Recents.
  It never creates Liked Songs: JavaScript does that after the first
  launch's 2.5.2 import.
- `CarPlayPlayer.swift` plays through the app's one engine
  (`PlaybackHub.shared` in `@synq/audio`), with track ids like `12:c1` (a
  colon, so they never collide with JavaScript's `12.1a`). It keeps the
  player session (`synq.player.session` in `preferences.db`) up to date in
  the same shape as `session.ts`, and ports `shuffleQueue` and
  `unshuffleQueue` for the Shuffle button. A reshuffle reaches JavaScript
  only once taps pause (0.4 s), and until then CarPlay's own record of the
  queue it published wins over the stored session, so quick taps don't
  undo each other. When CarPlay connects with nothing loaded, it loads the
  last session, paused, so the car's play button resumes it.

Not yet native: equalizers (CarPlay-started songs play flat until the app
opens, when JavaScript takes the queue over and applies them).

## With JavaScript

`src/features/player/car-play.ts` listens to this module's events:
`session` (CarPlay started a queue or reshuffled it) hands JavaScript the
session and native's keys, and it takes the queue over (`adoptSession`), so
the song playing carries on; `library` refreshes the library queries.
While it listens, JavaScript saves the session and native doesn't. A
reload makes a new module that starts listening before the old one is torn
down, so only the module listening last can detach.

At launch, `restoreSession` asks native for its queue first: if it holds the
session's songs (CarPlay played before React Native started), JavaScript
takes it over instead of loading the session paused.

## The entitlement

`com.apple.developer.carplay-audio` is granted per App ID on request. Apple
has granted it, and it's on both App IDs (SYNQ and SYNQ Dev, under
Additional Capabilities), so `CARPLAY_ENTITLEMENT` in `app.config.ts` is
`true` and every build carries it. Setting it to `false` would put it only in
simulator builds (an entitlements file for the simulator SDK alone).

## Trying it

Simulator → I/O → External Displays → CarPlay, on an iOS 26 simulator.
`scripts/sim.sh seed` first for songs.

iOS 27 simulators can't show CarPlay yet: Xcode 27's DeviceHub has no
CarPlay display, Xcode 26.5's Simulator asks iOS 27 for a screen mode it
lacks, and iOS 27's CarPlay treats any other simulated screen as AirPlay,
not a car. Xcode 27's CarPlay Simulator (in DeviceHub) drives only a real
iPhone, which needs the entitlement.
