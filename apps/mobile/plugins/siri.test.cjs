const assert = require("node:assert/strict");
const { test } = require("node:test");
const { addSiriToAppDelegate } = require("./with-siri.cjs");

const TEMPLATE = `internal import Expo
import React

@main
class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?

  // Linking API
  public override func application() {}
}
`;

test("adds the Siri intent handler to the AppDelegate, once", () => {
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
  assert.equal(addSiriToAppDelegate(once), once);
});

test("fails loudly when the AppDelegate template changes", () => {
  assert.throws(
    () => addSiriToAppDelegate("class AppDelegate {}"),
    /with-siri/,
  );
});
