# AGENTS.md

## Repository summary

SYNQ is Shawn's offline music player for iOS: people import their own audio
files and play them, with playlists, artists, albums, and a queue. 3.0 is
free, with no ads. It is on the App Store as `com.directedbyshawn.synq`, live
version 2.5.2. This repository is the 3.0 rewrite: an Expo app
(`apps/mobile`), a native playback module (`packages/audio`), and the
library database with the 2.5.2 importer (`packages/db`). The plan of
record is [docs/rewrite.md](docs/rewrite.md); read it before asking design
questions, and treat its decisions as settled.

The tooling, checks, workflow, and skills come from Shawn's app Vera
(`~/dev/vera`). When something here is unclear, Vera's equivalent is the
reference; never edit Vera from this repository.

## iOS only

SYNQ has only ever shipped on iOS, and 3.0 is iOS only. Don't write Android
code, `.android.tsx` files, or Android config. Keep native modules'
JavaScript API platform-neutral so Android can be added later.

## Stored data

**Every library survives every update**: songs and their files, artwork,
artists, albums, track numbers, playlists and their order, Liked Songs,
preferences, and the app icon.

- A schema change is a migration on top of the last one (`pnpm db:generate`
  in `packages/db`), with a test that runs it on a database from before it.
  Data a migration changes or drops is a decision for Shawn, in the PR.
- **People can see every file SYNQ stores.** The app keeps everything it
  stores in `Documents/`, which the Files app shows: no hidden folders, no
  files in `Library/Application Support/`, and no derived copies (such as
  thumbnails) kept where Files can't see them. Only short-lived work, like
  an import or export in progress, goes in the cache.
- Audio and artwork live under `Documents/`, named for what they hold
  (`Songs/{Artists} - {Title}.mp3`, `Album Covers/...`), stored as paths
  relative to `Documents/`. Only the organizer
  (`packages/db/src/library/organize.ts`) moves or renames them, through
  its journal, to match those names. Never change a file's contents, and
  never delete one except by deleting what it belongs to.
- Alternate app icon names (`icon-blue`, `icon-mint`, ...) never change:
  iOS remembers the choice by name (`apps/mobile/assets/icons/README.md`).

**The 2.5.2 importer is done.** `packages/db/src/legacy/` reads a 2.5.2
library once, on the first launch of 3.x, and writes it into the current
schema; a failure rolls back and retries on the next launch. It and its
fixtures (`packages/db/fixtures/legacy-2.5.2/`) are restricted: change them
only when Shawn asks, or when a schema change breaks its tests, and then
only to write the new schema. Its tests run the synthetic and the captured
2.5.2 libraries through it on every PR, so a feature doesn't need to think
about 2.5.2 beyond keeping them green.

## Project knowledge

Record decisions, plans, and durable context as Markdown in this repository
(`docs/`, package READMEs). Do not use external memory or task CLIs (such
as UAV) or Claude Code auto memory for this project.

## Feature workflow

Shawn starts each feature or fix in its own T3 Code worktree and thread
(`t3.json` runs `scripts/worktree-setup.sh` on creation). Follow the
`synq-feature` skill. In short:

- Work only in the worktree and branch you were given. T3 names the branch;
  do not rename it.
- Verify in this worktree's own simulator (`scripts/sim.sh`), never another
  worktree's or a shared one. Load the `synq-simulator` skill before any
  simulator use: simulators start only through `scripts/sim.sh`, which
  waits in the machine-wide queue SYNQ shares with Vera (up to three
  devices at once, and a boot never overlaps a performance measurement).
  Open a device in T3's Device panel (`device_open`) at most once, and
  close it (`device_close`) before `scripts/sim.sh down`. Shut the device
  down as soon as you have your evidence, and always before you end your
  turn; never leave simulators running. A Stop hook sends you back if one
  is still up, and the queue deletes devices left idle for 30 minutes.
- Native builds (`xcodebuild`, `expo prebuild` and a build, EAS local
  builds) run under the heavy-work lock SYNQ and Vera share:
  `scripts/bench/with-lock.sh <command>`. `scripts/sim.sh` and
  `scripts/phone.sh` take it around their own builds.
- UI changes need screenshots (before and after where something changed);
  motion and gestures need a video. Upload with `scripts/evidence.sh` and
  put them in the PR description. Never commit PR assets.
- Keep each pull request to one coherent change, with a description
  covering the summary, the evidence, and the validation that was run.
  PRs target `main`.
- Open the PR, review your own diff, wait for CI to pass, start the dev
  server (`scripts/phone.sh up`), then tell Shawn it is ready to test and
  **stop**. Shawn tests every change on his phone before it merges, and
  you refine it on the branch until he's happy.
- Merge only after Shawn approves that PR in the thread ("merge it", "ship
  it", "approved"), following the `merge` skill. Approval of one PR is not
  approval of another.
- Never commit directly to `main`. Do not leave work
  uncommitted between sessions; push it and note its state in the PR.

## Accessibility

Every UI change goes through the `accessibility` skill: build it in,
verify it before handing back, and say in the PR what you checked. The
skill is portable and Shawn copies it to other projects, so keep it free
of SYNQ details; they go here.

- Native first: native tabs and stacks, `@expo/ui` (SwiftUI) controls, SF
  Symbols, and the text styles and color tokens in
  `apps/mobile/src/global.css`, not hard-coded sizes or colors.
- In your simulator, set the text size, appearance, and Increase Contrast
  with `xcrun simctl ui <udid> content_size accessibility-extra-extra-extra-large`,
  `appearance light|dark`, and `increase_contrast enabled`. Turn on Reduce
  Motion in the simulator's Settings app.
- VoiceOver doesn't run in the simulator. Read what it would say from
  agent-device's `snapshot` (the accessibility tree), and give Shawn
  VoiceOver steps to try on his phone with the PR.
- Lint (`tooling/eslint/accessibility.ts`) flags a pressable without a role
  or an accessible name, an icon-only button or menu without a label, and
  text that can't scale or has a size cap. Turning one of those rules off
  needs a reason after `--`.

## Releases

Follow the `synq-release` skill and [docs/releasing.md](docs/releasing.md).
Don't release anything (store builds, `eas update`, submissions) unless Shawn
asks for that step by name.

**Every feature and change ships in a store build.** Over-the-air updates
are only for hotfixes: something broken in a released build that JavaScript
alone can fix, sent when Shawn asks for one. So a change's JavaScript and
native code reach people together, and its JavaScript can rely on its own
native code: don't hold back a JavaScript change, or add a "does native
support this" check, for binaries without the native side. A hotfix is
built from the tag of the store build it fixes, never from `main`
(docs/releasing.md → Hotfixes).

Build numbers continue above 99 (EAS keeps them, `appVersionSource: remote`).
Store builds use release Xcode (`/Applications/Xcode-27.app`).

## Phone builds

Shawn's phone has two SYNQ apps side by side: **SYNQ** (the App Store,
production) and **SYNQ Dev** (`com.directedbyshawn.synq.dev`, amber icon).
Every development binary is SYNQ Dev. See
[apps/mobile/README.md](apps/mobile/README.md#synq-dev).

- When your worktree's work is ready to test, run `scripts/phone.sh up` in
  it. One Metro serves the Mac's Wi-Fi address and, through a Tailscale
  proxy, his tailnet. It prints a block to send him as it is, first in your
  message, every time: the **open links** as a Markdown list (one tap opens
  SYNQ Dev on this worktree's server), then each server address in its own
  code block. Keep the links as list items in `[label](url)` form, never in
  backticks, never bare, never the `synq-dev://` URL.
- **Native builds only when native code changed.** `phone.sh up` compares
  the worktree's native fingerprint with main's. A worktree that changed
  native code gets its own dev client (built once, about 15 minutes, and
  cached); he installs it from the install link, and `phone.sh down` prints
  main's install link to put main's back. Tell Shawn when he has to install
  something; otherwise he only taps the open link.
- Keep it up until the PR merges or Shawn drops the work, then
  `scripts/phone.sh down`. A server the phone hasn't loaded from in 24
  hours stops on its own.

## Required validation after changes

At the end of every run, run these in order:

1. `pnpm run lint`
2. `pnpm run typecheck`
3. `pnpm run test`
4. `pnpm run react-doctor --base origin/<PR base>` when the app changed

If all succeed, run `pnpm run format:fix`, then summarize the changes.

Lint enforces the React rules: the React Compiler handles memoization (no
`useMemo`, `useCallback`, or `memo`; `pnpm test` also checks every file
compiles under it); the library is read through TanStack Query
(`useSuspenseQuery` with `select`), never in an effect; `useContext` is
banned in favor of stores with selectors; and `useEffect` is banned except
with an `eslint-disable-next-line` comment saying why nothing else works.
Animations never animate layout (`synq/no-layout-animation`). CI also
exports the iOS bundle, reports Reassure render timings, and labels PRs
that change native code ("📱 Native Change"). Every PR says "Native change:
no" or "yes" in its release notes, and CI checks it.

Two more rules, also enforced by lint:

- **User actions respond instantly.** A tap shows its result right away.
  Writes to the library are local but still asynchronous: give the
  mutation an `onMutate` that updates the query data it affects (rolled
  back in `onError`), then close the sheet or navigate immediately. When
  the app creates something, it makes the ID itself and passes it along.
  Don't `await mutateAsync` before responding or disable a control while
  `isPending`. Report a failure with `.catch(() => Alert.alert(...))`. Use
  a ref, not `isPending`, to stop a double submit.
- **Search is debounced and never flickers.** Every search goes through
  `useSearchText` and `useSearchQuery`
  (`apps/mobile/src/features/search/use-search-query.ts`): the query waits
  for typing to pause, and the previous results stay up until the next ones
  arrive. Lint flags a call to a `search*` function, or a `queryKey`
  carrying search text, anywhere else.

**No explanation text under self-explanatory UI.** Don't add footers,
captions, or hint text that explain an option, button, or field whose
label already says what it does. Add one only when Shawn asks for it.
