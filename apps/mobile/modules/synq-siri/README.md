# Siri and Shortcuts

Everything Siri and Shortcuts can do in SYNQ runs natively, in the app, with
the app closed or the phone locked: iOS launches the app in the background
for it, and React Native starts only with the phone's window scene. The work
is in `HandsFree.swift`; the library writes are `LibraryStore`'s
(`modules/synq-library`), made as `@synq/db` makes them, and while JavaScript
runs they refresh its queries (`src/features/library/native-changes.ts`).

## Siri: SiriKit's media intents

`SiriIntents.swift`, handed out by the AppDelegate's
`application(_:handlerFor:)` (`plugins/with-siri.cjs`):

| Intent                        | Says                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `INPlayMediaIntent`           | "Play Road Trip in SYNQ", "Shuffle my liked songs in SYNQ", "Play SYNQ"        |
| `INUpdateMediaAffinityIntent` | "I like this song", "Like this in SYNQ"; "I don't like this song" unlikes it   |
| `INAddMediaIntent`            | "Add this to my Road Trip playlist": makes Road Trip when there isn't one yet |

Siri sends likes and adds to the app playing, so they need no "in SYNQ"
while SYNQ plays. "This song" is the one playing or paused, else the stored
session's (the app was closed). A song can also be named ("I like
Tidewater"); albums, artists, and playlists can't be liked.

A playlist named aloud is the one with the same name as the app compares
names (`nameKey`), else the same ignoring punctuation and accents, then the
same without "my" and "playlist" around it; Liked Songs also answers to "my
favorites" and the like. Only the same name: "Road" never lands in "Road
Trip". With none, SYNQ makes it (`createPlaylist`), with capitals if Siri
heard it all in lowercase.

Every handler acts itself and answers `.success`: `.handleInApp` sends the
intent on to `application(_:handle:completionHandler:)`, which iOS 27 no
longer calls.

## Shortcuts: App Intents

`app/SynqAppIntents.swift` is compiled into the app target, not this pod
(`plugins/with-siri.cjs` copies it into `ios/SYNQ/`): iOS reads App Intents'
metadata from the app's own code. Its actions show in the Shortcuts app, on
the Action Button, and in automations:

- Play Playlist, Play Album, Play Artist, Play Song (each with Shuffle), and
  Shuffle All Songs
- Resume, Pause, Next Song, Previous Song
- Like Current Song, Unlike Current Song, Add Current Song to Playlist

Playback actions are `AudioPlaybackIntent`s, so they start audio from the
background. `SynqShortcuts` gives Siri phrases that work with no setup (Like,
Unlike, Add to Playlist, Play Playlist, Shuffle All, Resume), each naming the
app; the AppDelegate teaches Siri the playlists' names at launch and when the
app leaves the screen. Don't rename the intents or entities: shortcuts people
made refer to them by name (`plugins/siri.test.cjs` checks).

## In a simulator

A simulator can't talk to Siri, but Shortcuts runs there. `synqDev.siri`
(`src/features/dev/siri-automation.ts`) runs the same handlers:

```sh
scripts/sim.sh eval "synqDev.siri.play('playlist', 'road trip')"
scripts/sim.sh eval "synqDev.siri.like()"            # "I like this song"
scripts/sim.sh eval "synqDev.siri.add('Night Drive')" # "Add this to my Night Drive playlist"
scripts/sim.sh eval "synqDev.siri.action('next')"     # a Shortcuts action's work
scripts/sim.sh eval "synqDev.siri.last"               # the last result
```
