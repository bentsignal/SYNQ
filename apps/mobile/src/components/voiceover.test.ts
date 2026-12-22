/**
 * Guards for what VoiceOver relies on that no type can check: headings carry
 * the header role (the rotor's Headings jump between them), and the native
 * row offers its menu as actions (swipe up or down on a row).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const APP = join(import.meta.dirname, "..", "..");

function sourceFiles(directory: string) {
  return readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".tsx"))
    .map((path) => join(directory, path));
}

/** Bold text at a title's size: a page's, a section's, or a sheet's heading. */
function looksLikeHeading(tag: string) {
  return (
    /\btext-(?:large-title|tab-title|title|title-2)(?![\w-])/u.test(tag) &&
    /\bfont-bold\b/u.test(tag)
  );
}

void test("text styled as a heading has the header role", () => {
  const missing = sourceFiles(join(APP, "src")).flatMap((file) => {
    const source = readFileSync(file, "utf8");
    // Each <Text ...> opening tag (also `Animated.Text` and `AnimatedText`),
    // however many lines it spans.
    const tags = source.match(/<(?:Animated\.?)?Text\b[^>]*>/gu) ?? [];
    return tags
      .filter(looksLikeHeading)
      .filter((tag) => !tag.includes('accessibilityRole="header"'))
      .map(
        (tag) =>
          `${file.slice(APP.length + 1)}: ${tag.replaceAll(/\s+/gu, " ")}`,
      );
  });
  assert.deepEqual(missing, []);
});

void test("the native row offers its menu's items as VoiceOver actions", () => {
  const row = readFileSync(
    join(APP, "modules", "synq-menu", "ios", "MenuRowView.swift"),
    "utf8",
  );
  assert.match(row, /override var accessibilityCustomActions/u);
  assert.match(row, /Menu\.accessibilityActions\(json: menuJSON\)/u);
});
