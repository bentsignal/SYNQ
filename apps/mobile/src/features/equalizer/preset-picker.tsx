import { Picker, Section, Text } from "@expo/ui/swift-ui";
import { pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";

import type { EqualizerCurve } from "@synq/db";

import type { SavedPreset } from "./saved-presets";
import { PRESETS, sameCurve } from "./curves";
import { useSavedPresets } from "./saved-presets";

/** Not a preset: the picker's choice for a curve someone shaped by hand. */
const CUSTOM = "";

function savedTag(id: string) {
  return `saved:${id}`;
}

function builtInTag(name: string) {
  return `built-in:${name}`;
}

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name);
}

const BUILT_IN = [...PRESETS].sort(byName);

/** The saved preset a curve is, if it's one. */
export function savedPresetFor(
  saved: readonly SavedPreset[],
  curve: EqualizerCurve,
) {
  return saved.find((preset) => sameCurve(preset.curve, curve));
}

/**
 * The preset menu: the presets someone saved, then the built-in ones, each
 * alphabetical. A curve that's neither reads Custom.
 */
export function PresetPicker({
  curve,
  onChoose,
}: {
  curve: EqualizerCurve;
  onChoose: (curve: EqualizerCurve) => void;
}) {
  const saved = [...useSavedPresets()].sort(byName);
  const savedMatch = savedPresetFor(saved, curve);
  const builtInMatch = BUILT_IN.find((preset) =>
    sameCurve(preset.curve, curve),
  );
  const selection =
    savedMatch !== undefined
      ? savedTag(savedMatch.id)
      : builtInMatch !== undefined
        ? builtInTag(builtInMatch.name)
        : CUSTOM;
  function choose(chosen: string) {
    const preset =
      saved.find(({ id }) => savedTag(id) === chosen) ??
      BUILT_IN.find(({ name }) => builtInTag(name) === chosen);
    if (preset !== undefined) onChoose(preset.curve);
  }
  return (
    <Picker
      label="Preset"
      selection={selection}
      onSelectionChange={choose}
      modifiers={[pickerStyle("menu")]}
    >
      {selection === CUSTOM && <Text modifiers={[tag(CUSTOM)]}>Custom</Text>}
      {saved.length > 0 && (
        <Section title="My Presets">
          {saved.map(({ id, name }) => (
            <Text key={id} modifiers={[tag(savedTag(id))]}>
              {name}
            </Text>
          ))}
        </Section>
      )}
      <Section title="Presets">
        {BUILT_IN.map(({ name }) => (
          <Text key={name} modifiers={[tag(builtInTag(name))]}>
            {name}
          </Text>
        ))}
      </Section>
    </Picker>
  );
}
