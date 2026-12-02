import type { EqualizerCurve } from "@synq/db";

import { BAND_LABELS, formatDb, presetNamed, roundDb } from "./curves.ts";

const TITLE = "SYNQ Equalizer";
const LABELS = ["Pre", ...BAND_LABELS] as const;

/**
 * A curve as text to send someone, readable on its own and pasted back
 * whole, with its preset's name, by `sharedFromText`:
 *
 *     SYNQ Equalizer: Bass Boost
 *     Pre −3 · 32 +6 · 64 +5 · 125 +4 · 250 +2 · 500 0 · 1K 0 · …
 */
export function curveText(
  curve: EqualizerCurve,
  preset: string | undefined = presetNamed(curve),
) {
  const values = [curve.preampDb, ...curve.gainsDb];
  const bands = LABELS.map(
    (label, column) => `${label} ${formatDb(values[column] ?? 0)}`,
  );
  return `${preset === undefined ? TITLE : `${TITLE}: ${preset}`}\n${bands.join(" · ")}`;
}

/** One column's value in shared text, or undefined when it isn't there. */
function valueOf(text: string, label: string) {
  // The label must stand alone, so "1K" isn't read from "16K" or "Pre" from
  // a word. Accepts the minus sign `formatDb` writes and a plain hyphen.
  const match = new RegExp(
    `(?:^|[^\\w.])${label}\\s*:?\\s*([+\\-−]?\\d+(?:\\.\\d+)?)`,
    "i",
  ).exec(text);
  if (match?.[1] === undefined) return undefined;
  const value = Number(match[1].replace("−", "-"));
  return Number.isFinite(value) ? roundDb(value) : undefined;
}

/** The longest preset name a paste keeps. */
const NAME_LIMIT = 40;

/** The title line's preset name ("SYNQ Equalizer: Late Night"), if any. */
const TITLE_LINE = new RegExp(`^.*${TITLE}[ \\t]*:?(.*)$`, "im");

/**
 * The curve in text `curveText` wrote, with the preset name its title
 * gives, or null when the text isn't a whole curve. The values are read
 * past the title, so a name can't be mistaken for one.
 */
export function sharedFromText(text: string) {
  const title = TITLE_LINE.exec(text);
  const body = title === null ? text : text.replace(title[0], "");
  const values = LABELS.map((label) => valueOf(body, label));
  if (values.some((value) => value === undefined)) return null;
  const [preampDb = 0, ...gainsDb] = values.map((value) => value ?? 0);
  const name = title?.[1]?.trim().slice(0, NAME_LIMIT).trim() ?? "";
  return {
    curve: { gainsDb, preampDb } satisfies EqualizerCurve,
    name: name === "" ? null : name,
  };
}

/** `name`, numbered past the names already `taken` (case aside): "Name 2". */
export function uniqueName(name: string, taken: readonly string[]) {
  const used = new Set(taken.map((each) => each.toLocaleLowerCase()));
  let candidate = name;
  for (let number = 2; used.has(candidate.toLocaleLowerCase()); number++) {
    candidate = `${name} ${String(number)}`;
  }
  return candidate;
}
