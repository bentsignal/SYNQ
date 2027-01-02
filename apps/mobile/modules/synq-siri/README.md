# Siri and Shortcuts

Everything Siri and Shortcuts can do in SYNQ runs natively, in the app, with
the app closed or the phone locked: iOS launches the app in the background
for it, and React Native starts only with the phone's window scene. The work
is in `HandsFree.swift`; the library writes are `LibraryStore`'s
(`modules/synq-library`), made as `@synq/db` makes them, and while JavaScript
runs they refresh its queries (`src/features/library/native-changes.ts`).

## The app's name

SYNQ is said "sync", which Siri can't tell from how it's spelled.
`app.config.ts` gives `plugins/with-siri.cjs` the spoken name, which goes in
Info.plist as `CFBundleSpokenName` (how Siri and VoiceOver say it) and
`INAlternativeAppNames` (what people can call it, with a "sounds like" hint).
SYNQ is "Sync" and SYNQ Dev is "Sync Dev", never plain "Sync", so the two
can sit on one phone: test "in Sync Dev" with a dev client.

App Shortcuts' `\(.applicationName)` takes alternative names too (WWDC22,
"Implement App Shortcuts with App Intents"): the build lists them in the
app's `Metadata.appintents/root.ssu.yaml`. For SiriKit, Apple's page still
says they need an Intents app extension, which SYNQ doesn't have; it was
written before apps could handle intents themselves. Only a phone can tell.

**Say "on Sync" or "using Sync".** "In Sync" sounds like \*NSYNC, and Siri
often hears the band: then the request never reaches SYNQ as one. The name
stays off the alternative names on purpose, since "Play NSYNC" in another
music app would open SYNQ. What SYNQ can do is treat it as its own name when a
request does arrive (`SpokenRequest`), and offer phrases with "on".

## Siri: SiriKit's media intents

`SiriIntents.swift`, handed out by the AppDelegate's
`application(_:handlerFor:)` (`plugins/with-siri.cjs`):

| Intent                        | Says                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `INPlayMediaIntent`           | "Play Road Trip in SYNQ", "Shuffle my liked songs in SYNQ", "Play SYNQ"       |
| `INUpdateMediaAffinityIntent` | "I like this song", "Like this in SYNQ"; "I don't like this song" unlikes it  |
| `INAddMediaIntent`            | "Add this to my Road Trip playlist": makes Road Trip when there isn't one yet |

Siri sends likes and adds to the app playing, so they need no "in SYNQ"
while SYNQ plays. "This song" is the one playing or paused, else the stored
session's (the app was closed). A song can also be named ("I like
Tidewater"); albums, artists, and playlists can't be liked.

A request that names nothing ("Play SYNQ") resumes. A
shuffle that names nothing ("Shuffle SYNQ", "shuffle music in SYNQ") plays
the whole library in a new random order each time, as Shuffle All Songs
does (`MediaSelection.shuffled`).

Siri doesn't pass on what was said. It fills in fields, and `SpokenRequest`
puts the request back together from them:

| Said                                       | What arrives                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| "Shuffle my liked songs in Sync"           | `reference` my, `sortOrder` recommended, `mediaName` "Sync"                               |
| "Shuffle my songs in Sync"                 | `reference` my, `mediaName` "sync"                                                        |
| "Shuffle Road Trip in Sync"                | `mediaName` "road trip in sync"                                                           |
| "Play Best Of Vices V1 in Sync"            | `sortOrder` best, `mediaName` "vices v1 in sync"                                          |
| "Play sad songs in Sync"                   | `moodNames` Sad, `mediaName` "sync"                                                       |
| "Play my 90s Hits playlist in Sync"        | `releaseDate` 1990 to 1999, no name                                                       |
| "Play my Sync playlist Best Of Vices V1"   | `mediaType` playlist, `mediaName` "Sync": the playlist's name is gone                     |
| "Shuffle my liked songs", heard "…\*NSYNC" | nothing: Siri turns on shuffle for what's playing, which SYNQ can't tell from the request |

Siri takes words like "best of", "new", "top", "sad", "rock", and "90s" out
of names, because they mean something to it. `SpokenHints` puts them back:
something whose whole name is what Siri heard plus the words those fields
stand for wins, so "Best Of Vices V1" is that playlist, not the album Vices
V1. When Siri lost the name altogether, SYNQ has it ask "What do you want to
play in SYNQ?" with the playlists, rather than resume something else.

For SiriKit the app's name goes after "in", or before "playlist" ("my Sync
playlist Road Trip"). "Play Road Trip on Sync" gets "I don't see an app for
that" in a simulator; "on" only works through the App Shortcuts' phrases.

A playlist added to by voice is the one with the same name as the app compares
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

- Play Playlist, Play Album, Play Artist, Play Song (each with Shuffle),
  Shuffle Playlist, Play Liked Songs, Shuffle Liked Songs, and Shuffle All
  Songs
- Resume, Pause, Next Song, Previous Song
- Like Current Song, Unlike Current Song, Add Current Song to Playlist

Playback actions are `AudioPlaybackIntent`s, so they start audio from the
background. `SynqShortcuts` gives Siri phrases that work with no setup (Like,
Unlike, Add to Playlist, Play and Shuffle Playlist, Play and Shuffle Liked
Songs, Shuffle All, Resume), each naming the app. iOS takes ten of these, and
1,000 phrases counting each playlist's. Siri
matches loosely, so a missing phrase can land on its neighbor ("Shuffle my
liked songs" on "Shuffle my songs"); give each its own. Simulators don't have
the model that matches them. The AppDelegate teaches Siri the playlists' names at launch and when the
app leaves the screen. Don't rename the intents or entities: shortcuts people
made refer to them by name (`plugins/siri.test.cjs` checks).

## Tests

What a request means and plays (`SpokenRequest.swift`, `SpokenHints.swift`,
`MediaSelection.swift`, `PlayerSession.swift`) builds as a Swift package too:
`pnpm test:swift` in `apps/mobile`. Finding a name in the library needs SiriKit's `INMediaSearch`, which macOS doesn't have, so check that in a
simulator.

## In a simulator

Shortcuts runs in a simulator. `synqDev.siri`
(`src/features/dev/siri-automation.ts`) runs the same handlers:

```sh
scripts/sim.sh eval "synqDev.siri.play('playlist', 'road trip')"
scripts/sim.sh eval "synqDev.siri.play('music', undefined, { shuffle: true })" # "Shuffle music"
scripts/sim.sh eval "synqDev.siri.play('unknown', 'sync', { shuffle: true, liked: true })" # "Shuffle my liked songs in Sync"
scripts/sim.sh eval "synqDev.siri.like()"            # "I like this song"
scripts/sim.sh eval "synqDev.siri.add('Night Drive')" # "Add this to my Night Drive playlist"
scripts/sim.sh eval "synqDev.siri.action('next')"     # a Shortcuts action's work
scripts/sim.sh eval "synqDev.siri.last"               # the last result
```

A simulator's Siri answers typed text from a UI test
(`XCUIDevice.shared.siriService.activate(voiceRecognitionText:)`), and its
log shows the fields it made of the text ("SiriKitFlowFrame", subsystem
`com.apple.siri.audio`). That's where the table above comes from.

## On a phone

Development builds write each request as it arrived, and what it played, to
`Library/Caches/siri-requests.log` (`SiriRequestLog.swift`):

```sh
xcrun devicectl device copy from --device <name> \
  --domain-type appDataContainer --domain-identifier com.directedbyshawn.synq.dev \
  --source Library/Caches/siri-requests.log --destination .cache/siri-requests.log
```
