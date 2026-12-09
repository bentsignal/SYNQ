const {
  withAppDelegate,
  withEntitlementsPlist,
  withInfoPlist,
} = require("@expo/config-plugins");

/**
 * Siri plays the library (modules/synq-siri): the Siri entitlement, SiriKit's
 * media intent handled in the app, and the AppDelegate method iOS asks for its
 * handler. Expo's AppDelegate subscribers don't forward it.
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

function addSiriToAppDelegate(contents) {
  if (contents.includes("SiriIntents.handler")) return contents;
  if (!contents.includes(ANCHOR) || !contents.includes("import Expo\n")) {
    throw new Error(
      "with-siri: AppDelegate.swift no longer matches the template it expects.",
    );
  }
  return contents
    .replace("import Expo\n", `import Expo\n${IMPORTS}`)
    .replace(ANCHOR, `${METHODS}${ANCHOR}`);
}

function withSiri(config) {
  const entitled = withEntitlementsPlist(config, (mod) => {
    mod.modResults["com.apple.developer.siri"] = true;
    return mod;
  });
  const described = withInfoPlist(entitled, (mod) => {
    mod.modResults.INIntentsSupported = ["INPlayMediaIntent"];
    mod.modResults.INSupportedMediaCategories = ["INMediaCategoryMusic"];
    mod.modResults.NSSiriUsageDescription = "Siri can play your music in SYNQ.";
    return mod;
  });
  return withAppDelegate(described, (mod) => {
    mod.modResults.contents = addSiriToAppDelegate(mod.modResults.contents);
    return mod;
  });
}

module.exports = withSiri;
module.exports.addSiriToAppDelegate = addSiriToAppDelegate;
