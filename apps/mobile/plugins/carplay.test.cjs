const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { ENTITLEMENT, plistOf } = require("./with-carplay.cjs");

const APP = path.join(__dirname, "..");

test("CarPlay's entitlement stays out of device builds until Apple grants it", () => {
  const config = fs.readFileSync(path.join(APP, "app.config.ts"), "utf8");
  assert.match(config, /const CARPLAY_ENTITLEMENT = false;/);
  assert.equal(ENTITLEMENT, "com.apple.developer.carplay-audio");
});

test("the simulator's entitlements are a property list with CarPlay in it", () => {
  const xml = plistOf({
    [ENTITLEMENT]: true,
    "keychain-access-groups": ["a&b"],
  });
  assert.match(
    xml,
    /<key>com\.apple\.developer\.carplay-audio<\/key>\n\t<true\/>/,
  );
  assert.match(xml, /<string>a&amp;b<\/string>/);
});
