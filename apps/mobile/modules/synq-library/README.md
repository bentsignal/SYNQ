# The library for native code

CarPlay, Siri, and Shortcuts read and write `Documents/SQLite/library.db`
without JavaScript, which may not be running. They share this pod
(`SynqLibrary`) rather than each keeping its own SQLite code:

- `Database`: a connection to the existing file (never creating one), WAL
  and busy-timeout aware, since JavaScript may be writing at the same time.
  It calls expo-sqlite's SQLite (`exsqlite3_*`), the copy JavaScript
  uses, so one SQLite in the process holds the file locks. A plain
  `sqlite3_*` call would link the system's copy, and two copies don't see
  each other's locks: JavaScript then read stale, mixed pages after every
  native write (`native-sqlite.test.ts` guards against it).
- `LibraryStore`: likes and playlists, each write made the way `@synq/db`
  makes it (`setSongLiked`, `ensureLikedPlaylist`, `createPlaylist`,
  `addSongsToPlaylist`, `removeSongsFromPlaylist`): AUTOINCREMENT ids, a new
  song at the end (the last position rounded down, plus one), `updated_at`
  touched only when something changed, playlist names cleaned and unique
  ignoring case. A song that isn't in the library writes nothing at all, so
  a library the 2.5.2 import hasn't filled stays empty for it.
- `SessionStore`: the player session JavaScript keeps in `preferences.db`.
- `LibraryChanges.post()` after a write: `SynqLibraryModule` passes it to
  JavaScript as a `change` event, which refreshes the library's queries
  (`src/features/library/native-changes.ts`), and CarPlay redraws its heart.

## Tests

`ios/Store` builds as a Swift package too. `pnpm test:swift` (in
`apps/mobile`) makes a database with the app's own migrations
(`packages/db/drizzle`), runs the scenarios in
`packages/db/src/library/native-writes.json` through `LibraryStore`, and
compares the result with the one `@synq/db` reaches
(`native-writes.test.ts`, which runs in CI). When `@synq/db`'s writes change,
regenerate the outcome there (`UPDATE_NATIVE_WRITES=1`) and make this side
match.
