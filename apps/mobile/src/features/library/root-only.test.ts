import assert from "node:assert/strict";
import { test } from "node:test";

import { rootOnly } from "./root-only.ts";

void test("a stack with pages above its root keeps only the root", () => {
  const state = {
    index: 2,
    key: "stack",
    routes: [{ name: "index" }, { name: "songs" }, { name: "album/[id]" }],
  };
  assert.deepEqual(rootOnly(state), {
    index: 0,
    key: "stack",
    routes: [{ name: "index" }],
  });
});

void test("a stack already on its root is left alone", () => {
  assert.equal(rootOnly({ index: 0, routes: [{ name: "index" }] }), null);
});
