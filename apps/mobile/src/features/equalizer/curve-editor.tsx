import { useRef, useState } from "react";
import { HStack, Slider, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityHidden,
  accessibilityLabel,
  accessibilityValue,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  rotationEffect,
} from "@expo/ui/swift-ui/modifiers";

import type { EqualizerCurve } from "@synq/db";

import { useTypeScale } from "~/components/text";
import { BAND_LABELS, formatDb, LIMIT_DB, roundDb } from "./curves";

/** The sliders' length, standing up. */
const TRACK = 176;
/** Each column's width: a slider's thumb, with a little room. */
const COLUMN = 30;
/** How often a drag is heard while it moves. */
const PREVIEW_EVERY_MS = 40;
/**
 * A change with no drag around it (VoiceOver's swipe up or down, which
 * SwiftUI's slider reports without `onEditingChanged`) is saved once the
 * changes stop for this long.
 */
const ADJUST_SAVE_MS = 600;

/**
 * A column's labels: they shrink a little to fit its width at larger sizes.
 * The slider already says its value and name, so VoiceOver skips these.
 */
const CAPTION = [
  accessibilityHidden(true),
  font({ textStyle: "caption2", weight: "medium" }),
  monospacedDigit(),
  lineLimit(1),
  minimumScaleFactor(0.6),
  foregroundStyle({ style: "secondary", type: "hierarchical" }),
];
const SECONDARY = foregroundStyle({ style: "secondary", type: "hierarchical" });

/**
 * Calls `send` at most every `ms`, with the latest value at the end of a
 * burst, so a drag is heard as it moves without flooding native.
 */
function throttled<Value>(ms: number, send: (value: Value) => void) {
  let last = 0;
  let pending: { value: Value } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    timer = undefined;
    if (pending === undefined) return;
    last = Date.now();
    const { value } = pending;
    pending = undefined;
    send(value);
  }
  return {
    push(value: Value) {
      pending = { value };
      const wait = last + ms - Date.now();
      if (wait <= 0) flush();
      else timer ??= setTimeout(flush, wait);
    },
    /** Drops what hasn't been sent: the drag ended and is saved instead. */
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}

function withValue(curve: EqualizerCurve, column: number, value: number) {
  // Column 0 is the preamp; the bands follow.
  if (column === 0) return { ...curve, preampDb: value };
  return {
    ...curve,
    gainsDb: curve.gainsDb.map((gain, band) =>
      band === column - 1 ? value : gain,
    ),
  };
}

function Column({
  label,
  name,
  value,
  onChange,
  onEditing,
}: {
  label: string;
  name: string;
  value: number;
  onChange: (value: number) => void;
  onEditing: (editing: boolean) => void;
}) {
  return (
    <VStack spacing={8} modifiers={[frame({ maxWidth: Infinity })]}>
      <Text modifiers={CAPTION}>{formatDb(value)}</Text>
      <Slider
        value={value}
        min={-LIMIT_DB}
        max={LIMIT_DB}
        step={0.5}
        onValueChange={onChange}
        onEditingChanged={onEditing}
        modifiers={[
          // Laid out across, stood up, then given its standing frame.
          frame({ width: TRACK }),
          rotationEffect(-90),
          frame({ height: TRACK, width: COLUMN }),
          accessibilityLabel(name),
          accessibilityValue(`${formatDb(value)} decibels`),
        ]}
      />
      <Text modifiers={CAPTION}>{label}</Text>
    </VStack>
  );
}

/**
 * One slider across, under its name and value: the accessibility sizes' layout,
 * where a column's labels can't be read at its width.
 */
function Row({
  name,
  value,
  onChange,
  onEditing,
}: {
  name: string;
  value: number;
  onChange: (value: number) => void;
  onEditing: (editing: boolean) => void;
}) {
  return (
    <VStack alignment="leading" spacing={4}>
      <HStack>
        <Text>{name}</Text>
        <Spacer />
        <Text modifiers={[monospacedDigit(), SECONDARY]}>
          {formatDb(value)}
        </Text>
      </HStack>
      <Slider
        value={value}
        min={-LIMIT_DB}
        max={LIMIT_DB}
        step={0.5}
        onValueChange={onChange}
        onEditingChanged={onEditing}
        modifiers={[
          accessibilityLabel(name),
          accessibilityValue(`${formatDb(value)} decibels`),
        ]}
      />
    </VStack>
  );
}

/** "1K" as people say it: "1 kHz". */
function bandName(label: string) {
  return label.endsWith("K") ? `${label.slice(0, -1)} kHz` : `${label} Hz`;
}

/**
 * The preamp and ten bands as upright sliders, in half-decibel steps. A drag
 * is heard as it moves (`onPreview`, a few dozen times a second) and saved
 * when it ends (`onCommit`). Lives in a SwiftUI list row. At the
 * accessibility sizes, they're sliders across, one under another, each with
 * its name and value in full.
 */
export function CurveEditor({
  curve,
  onPreview,
  onCommit,
}: {
  curve: EqualizerCurve;
  onPreview: (curve: EqualizerCurve) => void;
  onCommit: (curve: EqualizerCurve) => void;
}) {
  /**
   * The curve while a slider moves, and after it's let go until the saved
   * one arrives (`base` is what showed before), so it never jumps back.
   */
  const [held, setHeld] = useState<{
    curve: EqualizerCurve;
    base: EqualizerCurve | null;
  } | null>(null);
  if (held?.base != null && curve !== held.base) setHeld(null);
  const latest = useRef<EqualizerCurve | null>(null);
  const dragging = useRef(false);
  const adjustTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [preview] = useState(() =>
    throttled<EqualizerCurve>(PREVIEW_EVERY_MS, (next) => onPreview(next)),
  );
  const shown = held?.curve ?? curve;
  const { accessibility } = useTypeScale();

  function change(column: number, value: number) {
    const next = withValue(latest.current ?? shown, column, roundDb(value));
    latest.current = next;
    setHeld({ base: null, curve: next });
    preview.push(next);
    if (!dragging.current) {
      clearTimeout(adjustTimer.current);
      adjustTimer.current = setTimeout(() => editing(false), ADJUST_SAVE_MS);
    }
  }

  function editing(isEditing: boolean) {
    dragging.current = isEditing;
    clearTimeout(adjustTimer.current);
    adjustTimer.current = undefined;
    if (isEditing) return;
    preview.cancel();
    const done = latest.current;
    latest.current = null;
    if (done === null) return;
    setHeld({ base: curve, curve: done });
    onCommit(done);
  }

  const columns = [
    { label: "Pre", name: "Preamp", title: "Preamp", value: shown.preampDb },
    ...BAND_LABELS.map((label, band) => ({
      label,
      name: label.endsWith("K")
        ? `${label.slice(0, -1)} kilohertz`
        : `${label} hertz`,
      title: bandName(label),
      value: shown.gainsDb[band] ?? 0,
    })),
  ];
  if (accessibility) {
    return (
      <VStack spacing={14}>
        {columns.map((column, index) => (
          <Row
            key={column.label}
            name={column.title}
            value={column.value}
            onChange={(value) => change(index, value)}
            onEditing={editing}
          />
        ))}
      </VStack>
    );
  }
  return (
    <HStack spacing={0}>
      {columns.map((column, index) => (
        <Column
          key={column.label}
          label={column.label}
          name={column.name}
          value={column.value}
          onChange={(value) => change(index, value)}
          onEditing={editing}
        />
      ))}
    </HStack>
  );
}
