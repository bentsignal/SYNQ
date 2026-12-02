import type { EqualizerCurve } from "@synq/db";

import { BAND_LABELS, formatDb, presetNamed, roundDb } from "./curves.ts";

const TITLE = "SYNQ Equalizer";
const LABELS = ["Pre", ...BAND_LABELS] as const;

/**
 * A curve as text to send someone, readable on its own and pasted back
 * whole by `curveFromText`:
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

/** The curve in text `curveText` wrote, or null when it isn't one. */
export function curveFromText(text: string) {
  const values = LABELS.map((label) => valueOf(text, label));
  if (values.some((value) => value === undefined)) return null;
  const [preampDb = 0, ...gainsDb] = values.map((value) => value ?? 0);
  return { gainsDb, preampDb } satisfies EqualizerCurve;
}
