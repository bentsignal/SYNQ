const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const {
  addSiriToAppDelegate,
  INTENTS,
  spokenNameKeys,
} = require("./with-siri.cjs");

const TEMPLATE = `internal import Expo
import React

@main
class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // Linking API
  public override func application() {}
}
`;

test("adds the Siri intent handler and the shortcuts' start to the AppDelegate, once", () => {
  const once = addSiriToAppDelegate(TEMPLATE);
  assert.match(
    once,
    /import Expo\ninternal import Intents\ninternal import SynqSiri\n/,
  );
  assert.match(once, /handlerFor intent: INIntent/);
  assert.doesNotMatch(once, /handleIntent:completionHandler/);
  assert.ok(
    once.indexOf("SiriIntents.handler(") < once.indexOf("// Linking API"),
  );
  assert.ok(
    once.indexOf("SynqShortcutsUpdater.start()") <
      once.indexOf(
        "return super.application(application, didFinishLaunchingWithOptions",
      ),
  );
  assert.equal(addSiriToAppDelegate(once), once);
});

test("fails loudly when the AppDelegate template changes", () => {
  assert.throws(
    () => addSiriToAppDelegate("class AppDelegate {}"),
    /with-siri/,
  );
});

const SIRI = path.join(__dirname, "../modules/synq-siri");

test("declares every SiriKit intent the module handles", () => {
  const swift = fs.readFileSync(
    path.join(SIRI, "ios/SiriIntents.swift"),
    "utf8",
  );
  const handled = [...swift.matchAll(/case is (IN\w+Intent):/g)].map(
    (m) => m[1],
  );
  assert.deepEqual([...handled].sort(), [...INTENTS].sort());
});

test("the App Intents keep their names, which Shortcuts saves", () => {
  // A shortcut someone made refers to an action by its type's name: renaming
  // one breaks their shortcuts and Action Button.
  const swift = fs.readFileSync(
    path.join(SIRI, "app/SynqAppIntents.swift"),
    "utf8",
  );
  const intents = [
    ...swift.matchAll(/^struct (\w+): (?:AudioPlaybackIntent|AppIntent) \{/gm),
  ].map((m) => m[1]);
  assert.deepEqual(intents.sort(), [
    "AddSongToPlaylistIntent",
    "LikeSongIntent",
    "NextSongIntent",
    "PauseIntent",
    "PlayAlbumIntent",
    "PlayArtistIntent",
    "PlayLikedSongsIntent",
    "PlayPlaylistIntent",
    "PlaySongIntent",
    "PreviousSongIntent",
    "ResumeIntent",
    "ShuffleAllIntent",
    "ShuffleLikedSongsIntent",
    "ShufflePlaylistIntent",
    "UnlikeSongIntent",
  ]);
  const entities = [...swift.matchAll(/^struct (\w+): AppEntity \{/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(entities.sort(), [
    "AlbumEntity",
    "ArtistEntity",
    "PlaylistEntity",
    "SongEntity",
  ]);
});

test("every App Shortcut phrase names the app", () => {
  const swift = fs.readFileSync(
    path.join(SIRI, "app/SynqAppIntents.swift"),
    "utf8",
  );
  const provider = swift.slice(swift.indexOf("struct SynqShortcuts"));
  const phrases = [...provider.matchAll(/^\s+"(.+)",$/gm)].map((m) => m[1]);
  assert.ok(phrases.length > 10);
  for (const phrase of phrases) assert.match(phrase, /\\\(\.applicationName\)/);
  assert.equal(new Set(phrases).size, phrases.length);
});

test("Liked Songs has its own shuffle and play phrases, within iOS's limits", () => {
  const swift = fs.readFileSync(
    path.join(SIRI, "app/SynqAppIntents.swift"),
    "utf8",
  );
  const provider = swift.slice(swift.indexOf("struct SynqShortcuts"));
  const shortcuts = provider.split("    AppShortcut(").slice(1);
  // iOS takes ten App Shortcuts from an app.
  assert.ok(shortcuts.length <= 10);
  const phrases = (intent) =>
    shortcuts.find((shortcut) => shortcut.includes(`intent: ${intent}()`));
  for (const word of ["in", "on", "with", "using"]) {
    assert.ok(
      phrases("ShuffleLikedSongsIntent").includes(
        `"Shuffle my liked songs ${word} `,
      ),
    );
    assert.ok(
      phrases("PlayLikedSongsIntent").includes(`"Play my liked songs ${word} `),
    );
  }
});

/** The `with-siri` options app.config.ts gives a variant. */
async function siriOptions(variant) {
  const before = process.env.APP_VARIANT;
  process.env.APP_VARIANT = variant;
  try {
    // The variant is read when the module loads: a query loads it again.
    const { default: appConfig } = await import(
      `../app.config.ts?variant=${variant}`
    );
    const { plugins } = appConfig({ config: {} });
    return plugins.find(([name]) => name === "./plugins/with-siri.cjs")[1];
  } finally {
    if (before === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = before;
  }
}

test("Siri knows SYNQ as Sync, and SYNQ Dev only as Sync Dev", async () => {
  const store = await siriOptions("production");
  assert.deepEqual(spokenNameKeys(store.spokenName), {
    CFBundleSpokenName: "Sync",
    INAlternativeAppNames: [
      {
        INAlternativeAppName: "Sync",
        INAlternativeAppNamePronunciationHint: "sink",
      },
    ],
  });
  const dev = await siriOptions("development");
  assert.deepEqual(spokenNameKeys(dev.spokenName), {
    CFBundleSpokenName: "Sync Dev",
    INAlternativeAppNames: [
      {
        INAlternativeAppName: "Sync Dev",
        INAlternativeAppNamePronunciationHint: "sink dev",
      },
    ],
  });
});
