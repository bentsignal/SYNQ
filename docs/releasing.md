# Releasing SYNQ

Merging to `main` ships nothing. Shawn decides when to release, and asks for
each step by name.

| Step | Who | How |
| --- | --- | --- |
| Store build | Agent | The commands below, from a clean `main` |
| App Store metadata | Shawn, or an agent he asks | App Store Connect (app `6624313712`) |
| Submit for review | Only when Shawn says so | App Store Connect, or the API |
| Over-the-air update | Only for a hotfix, when Shawn says so | Hotfixes, below |

Every feature and change ships in a store build. Over-the-air updates are
only for hotfixes: something broken in a released build that JavaScript
alone can fix.

## Store build

First, the runtime version. Compare `main`'s native fingerprint with the
last store build's (its `mobile/build/<n>` tag):

```sh
cd apps/mobile && pnpm exec expo-updates fingerprint:generate --platform ios | jq -r .hash
```

If they differ and `RUNTIME_VERSION` in `app.config.ts` is still the one
that build had, raise it (`ios-1` to `ios-2`, and so on) in a pull request
and merge it first. Each runtime version then belongs to one native
build, and a hotfix for it can't reach binaries with other native code.

From a clean `main`, with release Xcode, under the heavy-work lock:

```sh
cd apps/mobile
source ~/.appstoreconnect/vera.env
export PATH="/opt/homebrew/bin:$HOME/.rbenv/shims:$PATH"
export DEVELOPER_DIR=/Applications/Xcode-27.app/Contents/Developer
../../scripts/bench/with-lock.sh eas build -p ios --profile production \
  --local --non-interactive --output /tmp/synq-production.ipa
xcrun altool --upload-app -f /tmp/synq-production.ipa -t ios \
  --apiKey "$EXPO_ASC_KEY_ID" --apiIssuer "$EXPO_ASC_ISSUER_ID"
```

EAS keeps the build number (`appVersionSource: remote`) and raises it on each
build. A build that fails after that leaves a gap, which is harmless. Tag what
was uploaded and push the tag:

```sh
git tag -a mobile/build/<n> -m "commit: $(git rev-parse HEAD)"
git push origin mobile/build/<n>
```

If signing fails, `eas credentials -p ios` manages the certificate and profile.
The team's one valid distribution certificate is shared with Shawn's other apps,
so never revoke or delete one.

## Versions

`version` in `app.config.ts` is the marketing version. An over-the-air
update reaches only binaries with the same `RUNTIME_VERSION`.

## Hotfixes

Only when Shawn asks for one. `main` holds work that hasn't shipped, some
of it needing native code the released build lacks, so a hotfix never comes
from `main`:

1. Branch from the tag of the store build it fixes (`mobile/build/<n>`),
   make the JavaScript fix there, and open a PR against `main` for it too,
   so the next store build has it.
2. From that branch, publish to the production channel (the runtime version
   is the one that build has):

   ```sh
   cd apps/mobile && eas update --channel production --message "<what it fixes>"
   ```

3. Tag the commit `mobile/update/<n>-<k>` (the store build, and the count of
   hotfixes on it) and push the tag.

## The App Store version

An App Store version is created once per marketing version, with the release
type set to manual so nothing goes live on approval until Shawn releases it.
`docs/rewrite.md` → Launch day lists what happens once 3.0 is live.

## Website

`apps/marketing-site` is the marketing site at [synq.cc](https://synq.cc), behind the App
Store's marketing, support (`/help`) and privacy (`/privacy`) links. `www.synq.cc`
and the old `synq.bentsignal.com` redirect to it, set on the Vercel project's
domains. It's a Next.js app exported to static files (`output: "export"`): every page
is prerendered to HTML, and links between pages prefetch and navigate without a reload.

Merging to `main` deploys it. The Vercel project (`synq`, team `bsx-sh`) is connected
to this repository with Root Directory `apps/marketing-site`, and builds on Vercel:

- `apps/marketing-site/vercel.json` deploys only `main` (`git.deploymentEnabled`), installs just
  the marketing site's part of the workspace, and serves `out/` with clean URLs.
- The project skips a deployment when a commit doesn't touch `apps/marketing-site` or its
  workspace dependencies ("Skip deployments when there are no changes").
- `ENABLE_EXPERIMENTAL_COREPACK=1` on the project makes Vercel use the pnpm version in
  `packageManager`. The root `package.json` requires exactly that version, and
  any other pnpm refuses to install.
- `engines.node` in `apps/marketing-site/package.json` sets Node 24.

A failed build leaves the previous deployment live. To deploy by hand, run
`vercel deploy --prod --scope bsx-sh` from the repository root (not `apps/marketing-site`).

Update its privacy policy whenever what the app collects changes.

## Design files

[design-assets.md](design-assets.md) says where the App Store art and its sources live.
