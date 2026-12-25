const fs = require("node:fs");
const path = require("node:path");
const {
  IOSConfig,
  withAppDelegate,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("@expo/config-plugins");

/**
 * Siri and Shortcuts (modules/synq-siri): the Siri entitlement, SiriKit's
 * media intents handled in the app, the AppDelegate method iOS asks for
 * their handler (Expo's AppDelegate subscribers don't forward it), and the
 * App Intents (`app/SynqAppIntents.swift`), compiled into the app target:
 * iOS reads App Intents' metadata from the app's own code.
 *
 * `spokenName` is how the app's name is said, since nobody reads "SYNQ" as
 * "sync" without being told, Siri included. Each variant needs its own, so
 * Siri can tell SYNQ from SYNQ Dev beside it.
 */

const IMPORTS = "internal import Intents\ninternal import SynqSiri\n";

const METHODS = `
  // Siri (modules/synq-siri, added by plugins/with-siri.cjs)
  @objc(application:handlerForIntent:)
  func application(_ application: UIApplication, handlerFor intent: INIntent) -> Any? {
    SiriIntents.handler(for: intent)
  }

`;

const ANCHOR = "  // Linking API\n";

const LAUNCH_ANCHOR =
  "    return super.application(application, didFinishLaunchingWithOptions: launchOptions)\n";

const LAUNCH = `    // Siri learns the playlists' names (modules/synq-siri, plugins/with-siri.cjs).
    SynqShortcutsUpdater.start()

`;

/** SiriKit's intents SYNQ handles (modules/synq-siri/ios/SiriIntents.swift). */
const INTENTS = [
  "INPlayMediaIntent",
  "INUpdateMediaAffinityIntent",
  "INAddMediaIntent",
];

/**
 * What Siri calls the app, and hears it called: `CFBundleSpokenName` is how
 * Siri and VoiceOver say it, and `INAlternativeAppNames` (up to three) is
 * what else people can say for it, in SiriKit's requests and wherever an App
 * Shortcut phrase has `\(.applicationName)`. The hint is Apple's "sounds
 * like" spelling. The app's own name can't be one of them (Apple's QA1950).
 */
function spokenNameKeys({ name, soundsLike }) {
  return {
    CFBundleSpokenName: name,
    INAlternativeAppNames: [
      {
        INAlternativeAppName: name,
        INAlternativeAppNamePronunciationHint: soundsLike,
      },
    ],
  };
}

const APP_INTENTS_SOURCE = path.join(
  __dirname,
  "../modules/synq-siri/app/SynqAppIntents.swift",
);
const APP_INTENTS_FILE = "SynqAppIntents.swift";

function addSiriToAppDelegate(contents) {
  if (contents.includes("SiriIntents.handler")) return contents;
  if (
    !contents.includes(ANCHOR) ||
    !contents.includes(LAUNCH_ANCHOR) ||
    !contents.includes("import Expo\n")
  ) {
    throw new Error(
      "with-siri: AppDelegate.swift no longer matches the template it expects.",
    );
  }
  return contents
    .replace("import Expo\n", `import Expo\n${IMPORTS}`)
    .replace(LAUNCH_ANCHOR, `${LAUNCH}${LAUNCH_ANCHOR}`)
    .replace(ANCHOR, `${METHODS}${ANCHOR}`);
}

/** The App Intents, copied beside the AppDelegate. */
function withAppIntentsFile(config) {
  return withDangerousMod(config, [
    "ios",
    (mod) => {
      const { projectRoot, platformProjectRoot } = mod.modRequest;
      const projectName = IOSConfig.XcodeUtils.getProjectName(projectRoot);
      fs.copyFileSync(
        APP_INTENTS_SOURCE,
        path.join(platformProjectRoot, projectName, APP_INTENTS_FILE),
      );
      return mod;
    },
  ]);
}

/** ...and compiled with the app target. */
function withAppIntentsSource(config) {
  return withXcodeProject(config, (mod) => {
    const projectName = IOSConfig.XcodeUtils.getProjectName(
      mod.modRequest.projectRoot,
    );
    const filepath = `${projectName}/${APP_INTENTS_FILE}`;
    if (!mod.modResults.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath,
        groupName: projectName,
        project: mod.modResults,
      });
    }
    return mod;
  });
}

function withSiri(config, { spokenName }) {
  const entitled = withEntitlementsPlist(config, (mod) => {
    mod.modResults["com.apple.developer.siri"] = true;
    return mod;
  });
  const described = withInfoPlist(entitled, (mod) => {
    mod.modResults.INIntentsSupported = INTENTS;
    mod.modResults.INSupportedMediaCategories = ["INMediaCategoryMusic"];
    mod.modResults.NSSiriUsageDescription = "Siri can play your music in SYNQ.";
    Object.assign(mod.modResults, spokenNameKeys(spokenName));
    return mod;
  });
  const delegated = withAppDelegate(described, (mod) => {
    mod.modResults.contents = addSiriToAppDelegate(mod.modResults.contents);
    return mod;
  });
  return withAppIntentsSource(withAppIntentsFile(delegated));
}

module.exports = withSiri;
module.exports.addSiriToAppDelegate = addSiriToAppDelegate;
module.exports.spokenNameKeys = spokenNameKeys;
module.exports.INTENTS = INTENTS;
