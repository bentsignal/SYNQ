const fs = require("node:fs");
const path = require("node:path");
const {
  IOSConfig,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("@expo/config-plugins");

/**
 * CarPlay (modules/synq-carplay): the CarPlay scene in the scene manifest
 * and the CarPlay audio entitlement.
 *
 * Apple grants `com.apple.developer.carplay-audio` per App ID, on request.
 * Until it has, a device build signed with it fails, so `entitlement: false`
 * (the default) puts it only in simulator builds, through an entitlements file
 * used for the simulator SDK alone. Simulators don't check entitlements against
 * a profile, but CarPlay there still needs it to list the app. Once Apple adds
 * it to both App IDs (SYNQ and SYNQ Dev), set `entitlement: true` and every
 * build carries it.
 */

const ENTITLEMENT = "com.apple.developer.carplay-audio";
const SIMULATOR_ENTITLEMENTS_FILE = "Simulator.entitlements";
const SIMULATOR_SETTING = '"CODE_SIGN_ENTITLEMENTS[sdk=iphonesimulator*]"';

/** The scene manifest's CarPlay entry, added beside the phone's. */
function withCarPlayScene(config) {
  return withInfoPlist(config, (mod) => {
    const manifest = mod.modResults.UIApplicationSceneManifest ?? {};
    mod.modResults.UIApplicationSceneManifest = {
      ...manifest,
      UISceneConfigurations: {
        ...manifest.UISceneConfigurations,
        CPTemplateApplicationSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "CarPlay",
            UISceneDelegateClassName: "SynqCarPlaySceneDelegate",
          },
        ],
      },
    };
    return mod;
  });
}

function withEntitlement(config) {
  return withEntitlementsPlist(config, (mod) => {
    mod.modResults[ENTITLEMENT] = true;
    return mod;
  });
}

/**
 * The simulator's entitlements: the app's, plus CarPlay. Registered first
 * among the plugins in app.config.ts, since a plugin's entitlements mod sees
 * what every plugin after it added.
 */
function withSimulatorEntitlements(config) {
  config = withEntitlementsPlist(config, (mod) => {
    const { introspect, projectRoot, platformProjectRoot } = mod.modRequest;
    // `expo config --type introspect` reads the mods without a project.
    if (introspect === true) return mod;
    const projectName = IOSConfig.XcodeUtils.getProjectName(projectRoot);
    fs.writeFileSync(
      path.join(platformProjectRoot, projectName, SIMULATOR_ENTITLEMENTS_FILE),
      plistOf({ ...mod.modResults, [ENTITLEMENT]: true }),
    );
    return mod;
  });
  return withXcodeProject(config, (mod) => {
    const projectName = IOSConfig.XcodeUtils.getProjectName(
      mod.modRequest.projectRoot,
    );
    setSimulatorEntitlements(
      mod.modResults,
      `${projectName}/${SIMULATOR_ENTITLEMENTS_FILE}`,
    );
    return mod;
  });
}

function escapeXml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** A property list of booleans, strings, numbers, arrays, and dictionaries. */
function plistValue(value, indent) {
  const pad = "\t".repeat(indent);
  if (typeof value === "boolean") return `${pad}<${String(value)}/>`;
  if (typeof value === "number")
    return `${pad}<integer>${String(value)}</integer>`;
  if (typeof value === "string")
    return `${pad}<string>${escapeXml(value)}</string>`;
  if (Array.isArray(value)) {
    const items = value.map((item) => plistValue(item, indent + 1));
    return [`${pad}<array>`, ...items, `${pad}</array>`].join("\n");
  }
  const entries = Object.entries(value ?? {}).flatMap(([key, item]) => [
    `${pad}\t<key>${escapeXml(key)}</key>`,
    plistValue(item, indent + 1),
  ]);
  return [`${pad}<dict>`, ...entries, `${pad}</dict>`].join("\n");
}

function plistOf(value) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    plistValue(value, 0),
    "</plist>",
    "",
  ].join("\n");
}

/**
 * Points the app target's simulator builds at `file`. The `xcode` package
 * that types this project object ships no types.
 */
function setSimulatorEntitlements(project, file) {
  /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
  const configurations = project.pbxXCBuildConfigurationSection();
  for (const configuration of Object.values(configurations)) {
    const settings = configuration?.buildSettings;
    // The app target: the only one with a product bundle identifier.
    if (settings?.PRODUCT_BUNDLE_IDENTIFIER === undefined) continue;
    settings[SIMULATOR_SETTING] = `"${file}"`;
  }
  /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
}

function withCarPlay(config, { entitlement = false } = {}) {
  config = withCarPlayScene(config);
  return entitlement
    ? withEntitlement(config)
    : withSimulatorEntitlements(config);
}

module.exports = withCarPlay;
module.exports.ENTITLEMENT = ENTITLEMENT;
module.exports.plistOf = plistOf;
