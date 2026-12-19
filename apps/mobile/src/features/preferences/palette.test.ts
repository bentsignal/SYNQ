import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { Contrast, Scheme, TokenName, Tokens } from "./palette.ts";
import { toHex } from "../player/backdrop-color.ts";
import { dimmed } from "../player/backdrop-colors.ts";
import {
  CONTRASTS,
  paletteFor,
  PLAYER_BACKDROP_MAX_LUMINANCE,
  PLAYER_TOKENS,
  SCHEMES,
} from "./palette.ts";
import { THEMES } from "./themes.ts";

/** `#rrggbb` or `rgba(r, g, b, a)`, as palette.ts writes them. */
function parse(color: string) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex?.[1] !== undefined) {
    const value = Number.parseInt(hex[1], 16);
    return {
      alpha: 1,
      rgb: [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const,
    };
  }
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(color);
  if (rgba !== null) {
    const [r, g, b, a] = rgba.slice(1).map(Number);
    if (r !== undefined && g !== undefined && b !== undefined) {
      return { alpha: a ?? 1, rgb: [r, g, b] as const };
    }
  }
  throw new Error(`Not a palette color: ${color}`);
}

/** Layers composited back to front (the first should be opaque). */
function composite(layers: readonly string[]) {
  let [r, g, b] = [0, 0, 0];
  for (const { rgb, alpha } of layers.map(parse)) {
    r = rgb[0] * alpha + r * (1 - alpha);
    g = rgb[1] * alpha + g * (1 - alpha);
    b = rgb[2] * alpha + b * (1 - alpha);
  }
  return [r, g, b] as const;
}

function linear(channel: number) {
  const c = channel / 255;
  return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: readonly [number, number, number]) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast of `front` drawn over `back` (back to front). */
function ratio(front: string, back: readonly string[]) {
  const behind = luminance(composite(back));
  const ahead = luminance(composite([...back, front]));
  return (Math.max(ahead, behind) + 0.05) / (Math.min(ahead, behind) + 0.05);
}

/** Text: WCAG 1.4.3 (AA), or 1.4.6 (AAA) with Increase Contrast. */
const TEXT = { increased: 7, standard: 4.5 } as const;
/** Symbols and edges that carry meaning: WCAG 1.4.11, raised with Increase Contrast. */
const GRAPHIC = { increased: 4.5, standard: 3 } as const;

interface Pair {
  /** What's drawn... */
  front: TokenName;
  /** ...over these, back to front. */
  back: readonly TokenName[];
  needs: Record<Contrast, number>;
}

function pair(
  front: TokenName,
  back: readonly TokenName[],
  needs: Record<Contrast, number>,
) {
  return { back, front, needs } satisfies Pair;
}

const SURFACES = [
  ["--color-background"],
  ["--color-background-grouped"],
  ["--color-background-elevated"],
] as const;

const TEXT_TOKENS = [
  "--color-foreground",
  "--color-muted",
  "--color-accent",
  "--color-destructive",
] as const;

/** Every pair the app draws, and the contrast each needs. */
const PAIRS = [
  ...TEXT_TOKENS.flatMap((front) =>
    SURFACES.map((back) => pair(front, back, TEXT)),
  ),
  // A lifted queue row, and the floating capsule before Liquid Glass.
  pair("--color-foreground", ["--color-background-elevated-2"], TEXT),
  pair("--color-muted", ["--color-background-elevated-2"], TEXT),
  // Play and Shuffle: accent text on a fill.
  pair("--color-accent", ["--color-background", "--color-fill"], TEXT),
  pair("--color-on-accent", ["--color-accent"], TEXT),
  // Chevrons, an unselected choice's circle, placeholder art on its fill.
  ...SURFACES.map((back) => pair("--color-subtle", back, GRAPHIC)),
  pair("--color-subtle", ["--color-background", "--color-fill"], GRAPHIC),
];

function stack(tokens: Tokens, names: readonly TokenName[]) {
  return names.map((name) => tokens[name]);
}

function check(tokens: Tokens, contrast: Contrast, label: string) {
  for (const { front, back, needs } of PAIRS) {
    const found = ratio(tokens[front], stack(tokens, back));
    assert.ok(
      found >= needs[contrast],
      `${label}: ${front} over ${back.join(" + ")} is ${found.toFixed(2)}:1, needs ${String(needs[contrast])}:1`,
    );
  }
}

const THEME_IDS = THEMES.map((theme) => theme.id);

void test("every token pair meets WCAG, for every accent and mode", () => {
  for (const theme of THEME_IDS) {
    for (const scheme of SCHEMES) {
      for (const contrast of CONTRASTS) {
        check(
          paletteFor(theme, scheme, contrast),
          contrast,
          `${theme} ${scheme} ${contrast}`,
        );
      }
    }
  }
});

void test("Increase Contrast never lowers a text color's contrast", () => {
  for (const theme of THEME_IDS) {
    for (const scheme of SCHEMES) {
      const standard = paletteFor(theme, scheme, "standard");
      const increased = paletteFor(theme, scheme, "increased");
      for (const front of [
        "--color-muted",
        "--color-subtle",
        "--color-accent",
      ] as const) {
        const back = ["--color-background"] as const;
        assert.ok(
          ratio(increased[front], stack(increased, back)) >=
            ratio(standard[front], stack(standard, back)),
          `${theme} ${scheme} ${front}`,
        );
      }
    }
  }
});

/** Backdrop colors at the player's brightest, across hues and chromas. */
function brightestBackdrops(contrast: Contrast) {
  const colors = new Array<string>();
  for (let hue = 0; hue < 2 * Math.PI; hue += 0.2) {
    for (const c of [0, 0.05, 0.1, 0.15]) {
      const color = dimmed(
        toHex({ c, h: hue, l: 0.95 }),
        PLAYER_BACKDROP_MAX_LUMINANCE[contrast],
      );
      assert.ok(color !== null);
      colors.push(color);
    }
  }
  return colors;
}

void test("the player's text reads over any backdrop", () => {
  for (const contrast of CONTRASTS) {
    const tokens = {
      ...paletteFor("blue", "dark", contrast),
      ...PLAYER_TOKENS[contrast],
    };
    for (const backdrop of brightestBackdrops(contrast)) {
      for (const [front, needs] of [
        ["--color-foreground", TEXT.increased],
        ["--color-muted", TEXT[contrast]],
        ["--color-subtle", GRAPHIC[contrast]],
      ] as const) {
        const found = ratio(tokens[front], [backdrop]);
        // The cap is exactly 7:1 for white; rounding to whole sRGB steps
        // can cost a few hundredths.
        assert.ok(
          found >= needs - 0.05,
          `player ${contrast}: ${front} over ${backdrop} is ${found.toFixed(2)}:1, needs ${String(needs)}:1`,
        );
      }
    }
  }
});

/** The `@variant <scheme> { ... }` declarations in global.css. */
function cssTokens(scheme: Scheme) {
  const css = readFileSync(
    new URL("../../global.css", import.meta.url),
    "utf8",
  );
  const block = new RegExp(`@variant ${scheme} \\{([^}]*)\\}`).exec(css)?.[1];
  assert.ok(block !== undefined, `global.css has no ${scheme} block`);
  return new Map(
    [...block.matchAll(/(--color-[\w-]+):\s*([^;]+);/g)].map((match) => [
      match[1],
      match[2],
    ]),
  );
}

void test("global.css starts with the standard blue palette", () => {
  for (const scheme of SCHEMES) {
    assert.deepEqual(
      cssTokens(scheme),
      new Map(Object.entries(paletteFor("blue", scheme, "standard"))),
    );
  }
});
