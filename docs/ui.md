# SYNQ 3.0 UI

The design of record for 3.0's screens. `docs/rewrite.md` has the
principles (native first, light and dark, one pastel accent, SF Symbols, no
explanation text under self-explanatory UI, nothing pops in). This file
says how each screen applies them. Build with Vera's idioms
(`~/dev/vera/apps/mobile`): `TabStack`/`TabTitle`, `Stack.Toolbar`,
`Stack.SearchBar`, `@expo/ui` SwiftUI (`Host`, `FieldGroup`, `ContextMenu`,
`Menu`, `List` + `ForEach` with `onMove`/`onDelete`), `SymbolIcon`,
LegendList through one shared list wrapper, `expo-image`.

## Tokens

`apps/mobile/src/features/preferences/palette.ts`, with the starting
values in `apps/mobile/src/global.css`. Every token has light and dark
values, each at standard contrast and with Increase Contrast. Dark:
background `#141414`; elevated surfaces `#1c1c1e` / `#2c2c2e`. Light:
white, with `#f2f2f7` / `#e5e5ea` above it and `#f2f2f7` behind grouped
forms (`background-grouped`). `fill` for placeholders and pressed rows;
`foreground`; `muted` for secondary text; `subtle` for tertiary (chevrons,
placeholders, an unselected circle); hairline `separator`; `accent` is the
person's theme (blue `#77adf8` in dark by default, a deeper `#086ad6` in
light) and is for tint, selection, and the now-playing indicator, not for
large surfaces; `on-accent` is text and symbols on it. Text styles follow
the HIG classes (`text-body`, `text-subhead`, `text-footnote`, ...).
Durations and times use tabular numbers.

Contrast: text tokens are at least 4.5:1 on every surface they sit on, 7:1
with Increase Contrast; `subtle` is at least 3:1 (4.5:1).
`palette.test.ts` checks every pair for every accent, and the lint rule
`synq/no-hard-coded-color` keeps colors out of components: use a class
(`text-muted`) or `useNativeColor("--color-muted")` for native views.

## Text size

SYNQ is usable at every text size, up to the largest accessibility size
(AX5), and follows Apple's apps in how it gets there.

- **Text scales as its iOS text style.** React Native text is `Text` from
  `src/components/text.tsx`, never React Native's own: its `text-*` class
  (`text-body`, `text-subhead`, ...) sets the iOS text style
  (`dynamicTypeRamp`), so at AX5 Body is 53 pt and a Large Title 60 pt, as in
  Apple's apps, where one factor for every size would make the title 121 pt.
  SwiftUI text uses `font({ textStyle })`; native text uses
  `UIFontMetrics` with `adjustsFontForContentSizeCategory`.
- **Rows grow with their text, and lists still lay them out by height.**
  Lists place rows without measuring them, so a row's height comes from the
  text size: `useTypeScale()` knows each style's size at the person's text
  size (`src/lib/dynamic-type.ts`, the same table `UIFontMetrics` scales by),
  and each row has a layout function (`songRowLayout`, `collectionRowLayout`,
  `queueRowLayout`) that every row and its list share. At the default size the
  heights are what they always were (64, 72, 60 pt).
- **At the accessibility sizes, layouts reflow.** Titles get a second line,
  the Library tab's cards become rows in one column, Play and Shuffle stack,
  the equalizer's upright sliders become sliders across with their names, and
  checklists put the detail under the name. The player's artwork gives up the
  room its bigger text needs.
- **Bars stop at the largest standard size**, as iOS's tab bar does: the
  mini player, a root tab's title, the floating capsules, and the volume
  bar's notice grow only to xxxLarge (`Text`'s `bar`). The capsules, the
  notice, and the player's buttons (which keep their size) show their names
  in the Large Content Viewer on a long press at the accessibility sizes. The
  mini player doesn't, as Music's doesn't: it sits in the tab bar, and a
  viewer of its own flickered there on a phone.
- **iOS's paste control draws nothing unless it has room around its label**,
  which grows with the text size: the equalizer's buttons leave 22 pt
  (`curve-actions.tsx`).
- Lint enforces it (`synq/scaled-text`, `synq/derived-row-height`), and
  `perf/text-size.perf.tsx` renders the rows at every size iOS offers.

## Shared pieces

- **Artwork**: `expo-image` of the cover's 200 px preview in lists and the
  whole cover in headers and the player, keyed by `artwork_version` so
  edits show at once; placeholder is a `fill` square with a subtle
  `music.note` (songs, albums), `music.note.list` (playlists),
  `music.microphone` (artists, circular), `heart.fill` in the accent (Liked
  Songs). Corner radius 6 at row size, 10 at header size; artists are
  circles. A 0.5 px stroke over the art keeps dark artwork off the
  background; nothing sits behind or around the art, so its edge is the
  component's edge.
- **Song row** (64 pt at the default text size, taller as text grows; see
  Text size): 48 pt
  artwork, title (`text-body`) over `artist · album` (`text-subhead
  muted`), trailing `ellipsis` button opening the song menu; long press
  opens the same actions as a context menu. The playing song's title is
  in the accent with an animated `waveform` symbol (paused: static).
  Album track lists show the track number in place of artwork.
- **Collection row** (playlists, albums, artists): 56 pt artwork, name,
  muted detail (`12 songs`, year, `Album · Artist`), chevron.
- **Play / Shuffle buttons** at the top of every song collection: two
  equal capsules on `fill`, accent symbol and label (`play.fill` Play,
  `shuffle` Shuffle).
- **Song menu** (the ellipsis and the context menu, one data definition):
  Play Next, Add to Queue, Add to Playlist…, Add to Liked / Remove from Liked,
  Pin / Unpin, Go to Album (not on an album page), Go to Artist (a Go to
  Artists submenu listing each by name when there are several; from the full
  player, either one closes it and opens the page in the tab underneath, as
  Apple Music's does), Edit Info,
  Equalizer (see docs/rewrite.md → Equalizer), Share (export with tags), Remove
  from Playlist (inside a user playlist), Delete from Library (destructive,
  confirmed with an alert: cancel first, destructive second). Run list
  changes after the menu closes (Vera's `afterMenuCloses`).
  Built as `NativeRow` (`src/components/native-row.tsx`): the React Native
  row inside a UIKit view (`modules/synq-menu`) that handles the touches.
  A finished tap flashes the row in `fill`, a long press lifts it into a
  `UIContextMenuInteraction`, and the trailing `ellipsis` is a `UIButton`
  showing the same menu as its primary action. Nothing is gray during a long
  press: the highlight waits for the finger to lift, since a touch that's still
  down may become a long press, and the lifted preview has a clear background,
  so only the content rises, in a shape with rounded corners (12 pt on a row,
  10 pt on a card, its artwork's), and with no system shadow, which shows through
  a clear shape as a dark box around the content. Behind it the app blurs and dims for as long
  as the menu is open (`FocusBackdrop.swift`), as Vera's message menu does, so
  the lifted row stands out from whatever was under it. A menu from the
  `ellipsis` lifts nothing and doesn't blur.
- **Swipe** (song rows, `RowSwipe.swift`): dragging a row right adds it to the
  queue, and left opens Add to Playlist. The row follows the finger over a symbol
  at the edge it left, which turns the accent with a tick at 72 pt, where letting
  go would do it. A drag to the right from the left fifth of the row stays iOS's Back. Adding to the queue
  from a swipe or a menu shows "Added to Queue" in a capsule above the mini player
  for 4 s (`queue-toast.tsx`), and a tap on it opens the queue. The import capsule
  comes first when both have something to say. The menu goes to native as
  JSON and is only built when a menu opens, so a recycled row costs a
  string compare. This replaced a SwiftUI `Host` per row (`ContextMenu`
  around a `Button`, plus a `Menu`): with 3,000 songs and six identical
  flings in a production bundle, SwiftUI rows dropped about 600 frames
  (100 slow), UIKit rows about 410 (60 slow), and plain React Native rows
  with no menus about 350 (60 slow), on a Mac at full load. Binaries
  without the module fall back to the SwiftUI row
  (`src/components/swiftui-row.tsx`). The separator is a React Native
  hairline. Share sends the file as imported until export writes tags into
  a copy.
- **Collection menu** (`src/features/library/collection-menu.ts`): a long
  press on a playlist, album, or artist, wherever one appears (lists,
  search, an artist's album cards), and the `ellipsis` on its own page,
  from one definition in the song menu's order: Play, Shuffle; Play Next,
  Add to Queue; Add to Playlist…, Pin; Go to Artist; Edit, Equalizer (albums
  only), Export; Delete. Its
  page leaves out Play and Shuffle (they're buttons there) and Go to
  Artist (the header links to them). A collection with no songs offers
  only Pin, Edit, and Delete. Liked Songs has no Delete. Deleting an album with
  songs opens a small sheet (an alert can't hold a switch) with "Also Delete
  12 Songs" on by default; an empty album gets the usual alert. Collection rows
  and the Library tab's and an artist's cards are `NativeRow`s without the
  `ellipsis` button or a separator, so a long press lifts them natively and
  lists cost what song rows cost. Cards (`card`) have no tap highlight at all. The queue's rows have no menu either; they
  drag and swipe instead.
- **Song picker** (`src/features/editing/song-picker.tsx`): a checklist of
  the library for an album's or a playlist's songs. One tap puts a song in or
  takes it out. It opens as its own sheet from the `plus` beside the `ellipsis`
  on a playlist or album page and from Add Songs in its empty state, saving at
  Done, and inside the edit and create sheets from Add/Remove Songs, saving with the
  sheet. The songs already there come first and start checked, then the rest
  in the Songs list's sort, in a Legend List of plain React Native rows (no
  native host per row, so 3,000 songs scroll freely), with a circle that
  fills with a check; the bar's search narrows what's listed and choices
  stay through it. The title counts them ("3 Selected"); Select All applies
  to what's listed. Back or Cancel discards. Done (`checkmark`, prominent)
  waits for a change: songs that stay keep their place, even if unchecked and
  checked again, and new ones go at the end in the order chosen.
- **Empty states** (`EmptyState`, one component for every empty page and
  every "no results"): a small `subtle` symbol (26 pt), a short `muted` title,
  and only the actions that help, as quiet capsules on `fill`, sitting in the
  upper part of the page. The symbol is decoration, so VoiceOver skips it.
  The empty library's, alone on its page, is centered, with "Get Started"
  and an arrow up to the `plus`: no button of its own, so the first import
  teaches where music always comes in. A light sheen crosses the text every
  few seconds and the arrow nudges up (SF Symbols' bounce); both stay still
  with Reduce Motion. A page that's empty and has no artwork drops its
  collection header, so there's no large placeholder: its name moves to the
  bar and the state stands alone (Liked Songs: "No Liked Songs" + Add Songs).
- **Errors**: `Alert.alert("Couldn't <Verb> <Noun>", "Try again.")`.

## Tabs

`NativeTabs`: **Library** (`music.note.house`), **Settings**
(`gearshape`), **Search** (search role). The mini player is the
`NativeTabs.BottomAccessory`.

### Library

- "Library" sits on the bar's own row (`RootTabTitle`, as on Settings),
  left-aligned opposite the `plus` menu: Import Files, Import Folder,
  Import from Video, Wi-Fi Transfer, Download, divider, New Playlist. A
  large title would leave that row's left half empty, with the title alone
  on the row below; pushed screens keep large titles, since their top left
  is Back.
- The bar is transparent, so at the top of the page there's no bar to see.
  Once the page has scrolled, glass ending in a very faint hairline fades
  in over 0.25 s, and fades out back at the top, which keeps the title readable
  over bright artwork. It's our own view (`modules/synq-header-glass`) that
  watches the page's scroll view natively, Library's and Settings' SwiftUI form
  alike: iOS's `hard` scroll edge effect had the look but cut in and out at once,
  and showed at the top of the page in Library, so it's hidden on these two
  screens, and on Playlist, Album, and Artist.
- Rows (accent symbol, label, chevron): Liked Songs (`heart`), Playlists
  (`music.note.list`), Artists (`music.microphone`), Albums
  (`square.stack`), Songs (`music.note`).
- **Pinned**: everything pinned, the latest pin first, with no limit. Pin and
  Unpin are in the menu of any playlist, album, artist, or song, and the section
  is gone when nothing's pinned.
- **Recents**: everything else, by when it was last played, or added if it never
  has been (docs/rewrite.md → Home). More loads as the list scrolls, until it has
  shown the whole library.
- **Nothing jumps.** A play moves its card only if the tab was left at the very top
  of the page (docs/rewrite.md → Home); left scrolled down, it finds everything
  where it was. A pin moves one card at once. Away from the top of the page, what's on screen stays
  where it is (`holdThroughMoves`, which won't hold on to a card that itself moved,
  or the list goes with it). Cards are keyed by what they show, so the ones around a
  move keep their artwork rather than fading in each other's.
- Both are the same two-column grid: artwork with two lines below. A tap opens a
  playlist, album, or artist, and plays a song, carrying on through the library
  as a tap in Songs does.
- Empty library: "No Music Yet", in the middle of the screen, with no
  buttons: every way to add music is in the `plus` menu.

### Songs, Albums, Artists, Playlists

LegendList screens with a large title, `Stack.SearchBar` filtering in
place (debounced, through `useSearchQuery`), and a sort menu in the
toolbar (`arrow.up.arrow.down`: the sort keys as a checked group and
Ascending/Descending as a second group). Sort keys: songs Title / Artist /
Album / Date Added; albums Name / Year / Artist; artists Name; playlists
Name / Date Added, Liked Songs always first. Songs starts with Play /
Shuffle. Playlists' toolbar adds `plus` (New Playlist), and Albums' and
Artists' add `plus` for New Album and New Artist (2.5.2 could create
both). The search bars hide under the large title until pulled down, as
in Apple Music. Liked Songs is the playlist screen (it's a playlist row).

### Playlist, Album, Artist

The header scrolls with the list: 240 pt artwork centered (artists: 180 pt
circle), name (`text-title` bold), detail line (`Album · 2021` with the
artist in the accent and tappable; `14 songs, 52 minutes`), then Play /
Shuffle. The bar's glass (`HeaderGlass`, as in Library) fades in once the
page has scrolled, and the name fades in on it once the header's name has gone
under. Toolbar `ellipsis` menu: the collection menu, with Sort By first
on playlists. Album: track-number rows and a footer `14 songs, 52 minutes`. Artist: "Albums" as a horizontal row
of 140 pt album cards, then "Songs".

### Editing (form sheets)

Native forms (`FieldGroup`) with Cancel (`xmark`) and Done (`checkmark`,
prominent) in the toolbar. The small sheets (New Artist, Add to Playlist)
are form sheets; the edit and create sheets push lists (the song picker,
Reorder Songs, Artists, Albums) inside their own stack, which a form sheet can't
hold, so they're page sheets, and Done saves everything the sheet changed
(`src/features/editing/draft.ts`):
- **Playlist**: artwork (tap to choose a photo: the system's picker, then Move and Scale over
  it, ours, since the system's own editor comes only with its old picker, which
  takes about five seconds to open), name,
  Add/Remove Songs (the song picker), and, with two songs or more, Reorder Songs (a
  SwiftUI `List` in edit mode: drag to reorder).
- **Album**: artwork, name, year, artists (toggle list), Add/Remove Songs, and
  Reorder Songs (same as a playlist's). A song is on one album, so adding one moves it here: see
  docs/rewrite.md → Adding a song to an album. Albums left empty stay, but whatever empties one offers to
  delete it, in an alert (Keep, then a destructive Delete), at that moment:
  unchecking the last song in the song picker, adding its last song to another
  album, Remove from Album or Delete from Library on its last song, or moving it
  in the song's own Edit Info. An album that was already empty
  never asks.
- **Artist**: artwork, name.
- **Song**: artwork, Use Album Artwork, title, artists (a toggle list), album
  (one choice: picking one goes back to the form, and tapping the checked one
  clears it), both with search. See docs/rewrite.md → Song artwork. The switch shows only on a song
  with an album. On, Edit Artwork asks whether to change the album's artwork or
  the song's: Album Artwork picks a photo for the album, Song Artwork picks one
  for the song and turns the switch off, once a photo is chosen. There's no
  Remove while it's on, since the cover isn't the song's. Off, Edit Artwork is
  Choose Photo and Remove Photo on the song alone.
- **Artists and Albums lists**: `plus` in the bar, opposite Back, opens New
  Artist or New Album over the list; Done closes it and the new one is already
  chosen. It's saved at that point, so canceling the edit sheet keeps it.
  Typing a name that isn't listed also offers it as a new one, created when
  the edit sheet saves. New Album opened from a song starts with the song's
  artists.
- **New Playlist / Album**: the same form as editing, with no field focused
  so the keyboard doesn't hide Add Songs, so someone can pick a picture and
  songs before it exists. From Add to Playlist, New Playlist
  starts with those songs and Done goes back to Add to Playlist, with the new
  playlist checked.
- **New Artist**: a small form sheet with the name field focused.
- **Add to Playlist**: a form sheet with a checklist of playlists (Liked
  Songs first) and a New Playlist row at the top. A playlist is checked when
  it holds every song, and shows a dash when it holds some of several. A tap
  checks or unchecks it; Done adds the songs to what's checked and removes
  them from what was unchecked, and Cancel or a swipe down discards.

## Player

- **Mini player** (bottom accessory): 32 pt artwork, title over artist
  (`text-footnote` semibold / `text-caption muted`), `backward.fill`,
  `play.fill` / `pause.fill`, and `forward.fill`. Tap opens the player. In
  the inline placement (tab bar minimized) it drops the artist line and
  `backward.fill`. "Not Playing" when the queue is empty. Its controls and
  artwork behave as the full player's do.
- **Full player** (full screen over the app, as Apple Music's is; it
  slides up, and a swipe down carries it off with the finger, the app
  showing behind it with rounded corners, then it slides off or springs
  back: `use-dismiss-drag.ts`): dark in light mode
  too, as Apple Music's is (`PlayerTheme`: the dark palette with brighter
  grays). Behind everything, soft pools of the artwork's own colors drifting
  slowly, never brighter than white text reads over at 7:1 and its gray text
  at 4.5:1 (with Increase Contrast, dimmer still, for 7:1) (`modules/synq-backdrop`, and the
  [player README](../apps/mobile/src/features/player/README.md#backdrop));
  binaries without it show a gradient in the artwork's colors. Large artwork
  at the top of the screen (screen width minus 52, at most 46% of the window's
  height, radius 12, soft shadow with the same radius) that eases to 85% scale
  when paused; a cover with its own rounded corners is
  zoomed until they're past the clip; title
  (`text-title` semibold, one line) over the artist (muted, tappable);
  `heart` toggle and `ellipsis` menu on the right, each small in a quiet 34 pt
  circle, the last circle's right edge at the timeline's right end and the
  `ellipsis`'s touch area 46 × 60 pt around its circle, which is the button, so
  all of it turns into the menu; a timeline of two
  nested capsules with no thumb, 7 pt tall and 14 pt while dragged, with round
  ends at every height (`BarSliderView.swift`), elapsed left and remaining right
  (`text-caption` tabular), hanging under the bar and taking up no room;
  `backward.fill`, large `play.fill` / `pause.fill`, `forward.fill`, centered
  between the timeline and the volume bar; the system volume (the same bar,
  between quiet `speaker.fill` and `speaker.wave.3.fill`); bottom row `shuffle`,
  `repeat` / `repeat.1` (white in a quiet circle when on), AirPlay route picker, `list.bullet`
  (queue). The artwork takes about the top half, and everything under it shares
  what's left in proportions measured off Apple Music (`player-layout.ts`).
- **Player colors**: nothing in the player wears the theme's accent, which can
  clash with the song's colors. On is white and off is translucent white, which
  takes on the backdrop behind it.
- **Player controls**: pressing one shrinks and dims the symbol itself, with
  nothing drawn around it beyond the heart's own circle (`icon-button.tsx`), in
  the player and the mini player.
- **Artwork on a skip** swaps in a single frame: the current cover stays up
  until the next is ready, with no fade and no empty frame, and the covers on
  either side of the current song are already decoded in memory
  (`SeamlessArtwork`, `artwork-prefetch.ts`). A song with no art shows the
  placeholder at once; going back to art, the placeholder stays until the image
  is drawn.
- **Long titles** (`marquee-text.tsx`) scroll at one speed, 30 pt/s, however
  long they are: a pause of 8 s, to the end, a pause of 3 s, and back. They fade to
  transparent at whichever edge cuts something off, with a real alpha mask
  since the backdrop moves (`modules/synq-fade`): at rest only the right edge
  fades, the left fades in once the text moves, and at the end only the left
  fades. Text that fits stays still and unfaded. Under Reduce Motion it's
  truncated. Binaries without the module clip.
- **Queue** (form sheet, detents medium and large): previous, play/pause, and
  next, then "Playing from
  <source>", the current song, then "Up Next"; toolbar Shuffle / Repeat
  toggles and Clear. Every Up Next row has a `line.3.horizontal` handle: a
  touch on it picks the row up at once, with no edit mode, and dragging near
  the edges scrolls. Rows swipe as iOS 27's table rows do: 44 pt circles with
  a symbol, 10 pt from the row and the edge, that grow in as the row opens
  over a rounded backing. Left opens Delete; right opens Add to Queue (at the
  edge) and Play Next. A short swipe let go still moving opens the row.
  Swiping past the open circles stretches the first into a capsule, and
  further still (half the row, or 32 pt past them) it takes the whole space
  with a haptic tap, where letting go does it; a fling past them does too. A
  deleted row's Delete shrinks with its gap as the rows below close it. Add to Queue and Play Next move the song to the back or the front
  of the cued run. Tap to play: the highlight waits 90 ms, so a touch that
  becomes a scroll or a swipe never flashes, and a touch that stops a fling
  only stops it. A new current song (a tap, a skip, a song ending) changes the
  list in place; a swipe's change slides, the moved song fading out where it
  was and in where it lands so it never crosses the rest. It's React Native
  rather than a SwiftUI `List`, which mounted a native view tree for every
  song and took about 15 seconds to open 3,000 of them, and which only
  reorders after a long press unless the whole list is in edit mode
  (`src/features/player/README.md`).

## Search

`Stack.SearchBar` in the search tab. Before typing: the library rows
(Playlists, Artists, Albums, Songs). Results in sections (Songs, Albums,
Artists, Playlists), songs playable in place, the others navigating.

The keyboard stays up while you type, through every search that settles. It
closes when you drag or tap anywhere on the page, press the keyboard's Search
key, or leave the screen.

## Settings

A native form (`FieldGroup`):
- **Appearance**: Theme (a page with Appearance, Automatic, Light, or
  Dark, checked, where Automatic follows the system; a choice crossfades the
  whole screen from one to the other, `ScreenCrossfade.swift`; and Color, a row of the
  seven accent swatches, the selected one ringed), App Icon (opens the icon picker: the seven icons in a grid,
  current one checked; the row itself doesn't repeat the current icon).
- **Playback**: Haptics toggle.
- **Library**: Backup & Restore (Back Up Library shares a zip; Restore
  from Backup picks one, including 2.5.2 backups; Erase Library, whose native
  alert's button stays off until "I want to erase my library" is typed, and
  takes the Library and Search tabs back to their first page). A task
  that finishes within 0.5 s shows nothing, so a small library doesn't flicker;
  a longer one shows its progress.
- **SYNQ**: Rate SYNQ, Contact Support, Source Code, X, Instagram, Discord, and
  the version in the section footer.

## Import

Everything imports through one background queue
(`src/features/import/queue.ts`), one file at a time. Screens don't own it, so
the app stays fully usable, and a second import just joins the line. Files
that fail don't interrupt anything: one alert names them when the queue is
done.

**A batch appears all at once.** Each song is written to the library as it
finishes, so a batch cut short keeps what it got and shows it on the next
launch, but library screens refresh only once, when the whole batch is done.
A library action during a batch (a like, a rename) refreshes as always, so it
can show the songs written so far; lists hold their position through that.

**Nothing moves when a batch lands.** Scrolled down a list, the rows on screen
stay exactly where they are and the new ones go in above them
(`ScreenList`, `isInsertionOnly`). At the very top of a list the new rows push
down, so they're seen arriving. The capsule floats over the screen and moves nothing.

**The capsule** floats above the mini player during any batch, Files or Wi-Fi,
on every tab, passing touches through: "Importing 3 of 12", then "12 Songs
Imported" for 1.8 s, as the songs appear. Files fly through too fast to read
one by one, so the count moves at most every 350 ms and covers a quarter of the
remaining distance each time (`stepCapsule`), its total never shrinks during a
batch, and it stays up at least 0.9 s. Files arriving during the result line
start a new batch in the same capsule.

**The App Store review prompt** comes 1.8 s after the first batch's songs have
appeared, once ever, and not after a batch with failures or if another import
has started by then; the next clean batch asks instead.

**Videos import as their sound**, for a song that's only out there as a
video (a screen recording of a post, say), by every route: Files, Folder,
Video, and Wi-Fi Transfer. The queue writes each video's sound to an M4A
file (`AudioExtractor.swift`) and imports that, named after the video, with
the video's middle frame as its cover. One AAC track is copied as it is;
anything else (a screen recording with the microphone on has two tracks,
played together) is mixed and encoded to AAC. Tags come from the sound
alone, so a recording's date isn't taken for the song's year. A video with
no sound fails in the batch's report. Builds without the native side hide
Import from Video and take audio only, except Wi-Fi Transfer, whose page
is built in: a video sent to one fails in the report.

- **Files**: Import Files opens the document picker (audio, video, and zip
  types, multiple) directly, with no sheet. A zip's songs import with the
  rest (`zip-import.ts`), so an album or playlist someone exported from SYNQ
  goes into another library in one pick, its tracks in their numbered order.
  The songs are found from the zip's table of contents, in the order Import
  Folder would take them unzipped, and counted into the batch from the
  start; then it's unzipped into the cache and its songs handed to the queue,
  and the zip and anything else it held are deleted. A playlist's zip makes
  the playlist again from its manifest (`zip-playlist.ts`): its songs import
  in the playlist's order, the playlist comes with the first one into the
  library (named "Road Trip 2" if "Road Trip" is taken), each after it is
  added as it lands, and the cover follows. The playlist is extra: if
  anything about it fails, the songs still import. A SYNQ backup is
  pointed to Restore from Backup instead, and a zip with nothing to import,
  password-protected songs, or more than the free space says so.
- **Video**: Import from Video opens the photo picker (`pick-videos.ts`),
  showing only videos, several at once, and needing no permission. The
  picked videos are copied into the cache and handed to the queue, which
  deletes each copy once its sound is in.
- **Folder**: Import Folder opens the document picker for a folder
  (`pick-folder.ts`). The songs in it and in the folders inside it import in
  the order Files lists them, folder by folder. Each is copied into the cache
  and handed to the queue, which moves the copy into the library; the folder
  itself is never changed. The batch counts every song from the start
  (`setIncoming`) and imports while later ones copy, and a file that
  won't copy fails in the batch's report like any other. Songs in iCloud Drive
  that aren't downloaded to the phone (`.Song.mp3.icloud`) can't be copied:
  an alert says how many, and offers to import the rest or cancel so they can
  be downloaded in Files first. A folder with nothing to import says so.
- **Wi-Fi Transfer**: a short glass sheet of plain views rather than a form:
  nothing scrolls, so iOS draws no band under its bar. An Allow Transfers switch,
  the address to open on a computer (selectable, with a copy button), and whether a
  computer is connected. No song list, no progress. Closing it stops nothing:
  someone can turn transfers on, close the sheet, and go on using the app while
  they send files. The sheet closes itself when a batch's first file starts
  arriving, and the capsule takes over. (The network's name would need location
  permission and the Wi-Fi Information entitlement, so it isn't shown.)

  **The switch** starts off on every launch, so a library doesn't go on taking
  files from the network because someone once flipped it. Once on, it stays on
  until it's turned off or the app is closed, through the sheet closing and the
  app going to the background. While it's off, the
  server stays up and refuses uploads, and the page says so. Turned off during a
  transfer, the file on its way finishes and the rest wait on the page.

  **The server** (`features/import/wifi-transfer.ts`) starts the first time
  someone opens Wi-Fi Transfer, since a listener can bring up iOS's Local
  Network prompt, which must never come at launch. After that it runs while the
  app does, and starts with the app on later launches, by which time iOS has its
  answer. iOS can reclaim the listener while the app is suspended, so returning
  to the foreground checks that it still answers and restarts it if not, on the
  same port. An older binary's server can't refuse uploads, so there it runs only
  while the switch is on.

  **The page** (`features/import/transfer-page-source/`: HTML, CSS, the logo, and
  typed browser TypeScript) builds into one self-contained file,
  since it has to work with no internet: charcoal, the theme's accent, the app
  icon at the top left with its arrows in that accent, like the alternate icons
  (and the tab's icon too), a big quiet drop area, and one line of copy. It holds
  a live link to the phone
  (Server-Sent Events on the same server), which carries whether transfers are
  on, the accent (a theme change on the phone changes the page right away), and
  how the import is going. A small level meter shows the link: breathing when
  connected, moving while sending, flat with "Transfers Off" and "Turn on Wi-Fi
  Transfer in SYNQ" while off, which never reads as an error, and pulsing gray
  with "Disconnected" only when the app is backgrounded or the phone is gone. A
  closed app shows at once: going to the background tells the page (unless music
  is playing, which keeps the server running), and a killed app's dropped stream
  sets off a check. Otherwise the server pings every second, and after 2.5 s of
  quiet the page asks; only no answer within 1.5 s counts as gone, so a Wi-Fi
  hiccup doesn't cost an upload in flight. Dropped files wait through any of that and go on by
  themselves. The sheet being closed changes nothing here.

  `pnpm build:transfer-page` writes the built page to
  `transfer-page.generated.ts`, which is committed, so Metro, `eas update`, EAS
  builds, and tests all use it with no build step of their own. `pnpm test` fails
  if it doesn't match its sources. It reaches binaries over the air like any other
  JavaScript: the native server is handed one string, as it always was.

  In progress, the page shows one line ("Sending 3 of 12", the file's name, and
  Cancel) and a hairline along the card's edge, then "Adding to your library",
  then "12 Songs Added". An upload that breaks off goes back to the front of the
  line; if only its response was lost, the page asks the phone first
  (`/uploaded`), so nothing arrives twice. A file that keeps failing with the
  phone there is listed under the card. On the phone, a broken upload isn't a
  failed import, so it brings no alert.

  **Done** (`completionDelay` in `features/import/progress.ts`) means: no upload
  is in flight, every received file has imported, and the page has nothing left
  to send. The browser uploads one file at a time, and each upload's
  `Content-Type` carries how many follow (`synq-remaining`), so the phone knows
  a gap between files isn't the end. After the last file the batch waits 1.5 s
  (so a second drop joins it). If the page said more would come and nothing
  starts for 8 s, the browser went away or the files were cancelled, and the
  songs land; anything sent after that is the next batch. A page that says
  nothing gets 6 s. Transfers going off ends the wait at once.
- **Export / Share**: tags written into copies, then the share sheet: one
  song as its file; an album, playlist, or artist as one zip named after
  it (`Album Name.zip`, stored rather than compressed, since audio doesn't
  compress). Album and playlist files are numbered in play order (`03
  Title.mp3`), so sorting by name gives that order; artist files are just
  titled. An export that takes more than half a second shows a banner at
  the top (`Exporting Album Name`, `3 of 14`, a progress bar, and `xmark`
  to cancel); the app stays usable underneath. One export runs at a time,
  and its temporary files go when the sheet closes.

  **A zip carries a manifest** in a hidden `.synq` folder beside the songs
  (`export-manifest.ts`): what it is (playlist, album, artist, or songs),
  its name, its songs' file names in order, and a playlist's cover. Anywhere
  else it's ignored and the songs are just files; importing the zip into
  SYNQ uses it to make the playlist again. Albums don't need it: their
  songs' tags already rebuild them.

- **Download** ([download-servers.md](download-servers.md)): a sheet with the
  server (a picker when there's more than one, starting on the default), a link
  field with a download button inside it, and what's on its way. A link starts
  at once and the field clears for the next. Songs
  join the import queue, and the capsule counts the whole download from the
  moment the server knows its songs. They appear together when it ends, or when
  the app leaves the front and it pauses. A download's row has a spinner, counts
  the song it's on if there's more than one, and fades when it's done.
  Tapping a download offers to cancel it. One that failed shows why, with an
  `xmark` that clears it. Servers lists
  what's been added, and a server shows its status, today's use if the server
  reports it, its address (hidden until asked), Default Server, and Remove.
  Adding one checks its address before saving.

## Updating from 2.5.2

While the importer runs on the first launch after the update, a full
screen in the splash color with the SYNQ mark and a native progress
indicator. On failure: "Couldn't Update Your Library" with Try Again; the
library is never shown empty because of a failed import.
