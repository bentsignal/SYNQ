import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  barMaxMultiplier,
  categoryOf,
  rowHeight,
  styleMultiplier,
  typeScale,
} from "./dynamic-type.ts";

/** React Native's font scales, extra small through AX5. */
const FONT_SCALES = [
  0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143,
  3.571,
];

void describe("typeScale", () => {
  void test("knows each size React Native reports", () => {
    FONT_SCALES.forEach((fontScale, index) => {
      assert.equal(categoryOf(fontScale), index);
    });
  });

  void test("has iOS's sizes at the default size and at AX5", () => {
    const standard = typeScale(1);
    assert.equal(standard.size("body"), 17);
    assert.equal(standard.size("largeTitle"), 34);
    assert.equal(standard.accessibility, false);
    const largest = typeScale(3.571);
    assert.equal(largest.size("body"), 53);
    assert.equal(largest.size("largeTitle"), 60);
    assert.equal(largest.accessibility, true);
  });

  void test("never shrinks text as the size grows", () => {
    for (const style of ["body", "caption2", "title1"] as const) {
      const sizes = FONT_SCALES.map((scale) => typeScale(scale).size(style));
      assert.deepEqual(
        sizes,
        sizes.toSorted((a, b) => a - b),
      );
    }
  });

  void test("starts the accessibility sizes at AX1", () => {
    assert.equal(typeScale(1.353).accessibility, false);
    assert.equal(typeScale(1.786).accessibility, true);
    assert.equal(typeScale(1.353).lines(1, 2), 1);
    assert.equal(typeScale(1.786).lines(1, 2), 2);
  });

  void test("stops bar text at the largest standard size", () => {
    assert.equal(typeScale(3.571, { bar: true }).size("body"), 23);
    assert.equal(barMaxMultiplier("body"), 23 / 17);
    assert.equal(styleMultiplier("body", 3.571, { bar: true }), 23 / 17);
  });
});

void describe("rowHeight", () => {
  void test("keeps a row's height at the default size", () => {
    const lines = [
      ["body", 1],
      ["subheadline", 1],
    ] as const;
    assert.equal(rowHeight(typeScale(1), 64, lines), 64);
  });

  void test("grows a row with its text", () => {
    const scale = typeScale(3.571);
    const height = rowHeight(scale, 64, [
      ["body", 2],
      ["subheadline", 1],
    ]);
    assert.ok(height >= 2 * 53 + 49);
    assert.equal(
      height,
      scale.lineHeight("body", 2) + scale.lineHeight("subheadline") + 20,
    );
  });
});
