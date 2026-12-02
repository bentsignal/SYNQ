import type { ReactNode } from "react";
import { Form, Picker, Section, Text, Toggle } from "@expo/ui/swift-ui";
import {
  pickerStyle,
  scrollContentBackground,
  tag,
} from "@expo/ui/swift-ui/modifiers";

import type {
  AlbumEqualizerMode,
  EqualizerCurve,
  SongEqualizerMode,
} from "@synq/db";
import { CATALOG_TABLES, getAlbum, getSongItems } from "@synq/db";

import { NativeHost } from "~/components/native-host";
import { useLibraryQuery } from "~/features/library/queries";
import { clipboardAvailable } from "~/lib/clipboard";
import {
  saveAlbumEqualizer,
  saveGlobalCurve,
  saveSongEqualizer,
} from "./actions";
import {
  albumChoice,
  resolveForAlbum,
  resolveForSong,
  setEqualizerPreview,
  songChoice,
  useEqualizerChoices,
} from "./choices";
import { CopyPasteRow } from "./copy-paste-row";
import { CurveEditor } from "./curve-editor";
import { presetNamed, PRESETS } from "./curves";
import { setGlobalEqualizer, useGlobalEqualizer } from "./global";

const MODE_LABELS = {
  album: "Album",
  custom: "Custom",
  global: "Global",
  off: "Off",
} as const satisfies Record<SongEqualizerMode, string>;

/** Not a preset: the picker's choice for a curve someone shaped by hand. */
const CUSTOM_PRESET = "";

/** A grouped SwiftUI form on the app's background, filling its screen. */
function EqualizerList({ children }: { children: ReactNode }) {
  return (
    <NativeHost style={{ flex: 1 }} className="bg-background">
      <Form modifiers={[scrollContentBackground("hidden")]}>{children}</Form>
    </NativeHost>
  );
}

function EnabledSection() {
  const { enabled } = useGlobalEqualizer();
  return (
    <Section>
      <Toggle
        label="Equalizer"
        isOn={enabled}
        onIsOnChange={(on) => setGlobalEqualizer({ enabled: on })}
      />
    </Section>
  );
}

/** The sliders and a preset to start from. Moving either one saves `curve`. */
function CurveSection({
  curve,
  onPreview,
  onSave,
}: {
  curve: EqualizerCurve;
  onPreview: (curve: EqualizerCurve) => void;
  onSave: (curve: EqualizerCurve) => void;
}) {
  const preset = presetNamed(curve) ?? CUSTOM_PRESET;
  return (
    <Section>
      <CurveEditor curve={curve} onPreview={onPreview} onCommit={onSave} />
      <Picker
        label="Preset"
        selection={preset}
        onSelectionChange={(name: string) => {
          const chosen = PRESETS.find((candidate) => candidate.name === name);
          if (chosen !== undefined) onSave(chosen.curve);
        }}
        modifiers={[pickerStyle("menu")]}
      >
        {preset === CUSTOM_PRESET && (
          <Text modifiers={[tag(CUSTOM_PRESET)]}>Custom</Text>
        )}
        {PRESETS.map(({ name }) => (
          <Text key={name} modifiers={[tag(name)]}>
            {name}
          </Text>
        ))}
      </Picker>
      {clipboardAvailable && <CopyPasteRow curve={curve} onPaste={onSave} />}
    </Section>
  );
}

function ModeSection<Mode extends SongEqualizerMode>({
  title,
  modes,
  mode,
  onChange,
}: {
  title: string;
  modes: readonly Mode[];
  mode: Mode;
  onChange: (mode: Mode) => void;
}) {
  return (
    <Section title={title}>
      <Picker
        selection={mode}
        onSelectionChange={onChange}
        modifiers={[pickerStyle("segmented")]}
      >
        {modes.map((option) => (
          <Text key={option} modifiers={[tag(option)]}>
            {MODE_LABELS[option]}
          </Text>
        ))}
      </Picker>
    </Section>
  );
}

/** Settings → Equalizer: what albums and songs follow by default. */
export function GlobalEqualizerScreen() {
  const { curve } = useGlobalEqualizer();
  return (
    <EqualizerList>
      <EnabledSection />
      <CurveSection
        curve={curve}
        onPreview={(next) =>
          setEqualizerPreview({ curve: next, kind: "global" })
        }
        onSave={saveGlobalCurve}
      />
    </EqualizerList>
  );
}

const ALBUM_MODES = ["global", "custom", "off"] as const;

/** An album's equalizer: the global one, its own, or none. */
export function AlbumEqualizerScreen({ albumId }: { albumId: number }) {
  const name = useLibraryQuery({
    key: ["equalizer", "album", albumId],
    read: (db) => getAlbum(db, albumId)?.name ?? null,
    reads: ["albums"],
    select: (value) => value,
  });
  const global = useGlobalEqualizer().curve;
  const { choice, resolved } = useEqualizerChoices((choices) => ({
    choice: albumChoice(choices, albumId),
    resolved: resolveForAlbum(albumId, choices, global),
  }));
  function custom(curve: EqualizerCurve) {
    return { curve, mode: "custom" as const };
  }
  return (
    <EqualizerList>
      <EnabledSection />
      <ModeSection<AlbumEqualizerMode>
        title={name ?? ""}
        modes={ALBUM_MODES}
        mode={choice.mode}
        onChange={(mode) =>
          saveAlbumEqualizer(albumId, {
            curve: choice.curve,
            mode,
            ...(mode === "custom" && choice.curve === null
              ? { curve: resolved.curve }
              : {}),
          })
        }
      />
      <CurveSection
        curve={resolved.curve}
        onPreview={(curve) =>
          setEqualizerPreview({
            albumId,
            kind: "album",
            setting: custom(curve),
          })
        }
        onSave={(curve) => saveAlbumEqualizer(albumId, custom(curve))}
      />
    </EqualizerList>
  );
}

const SONG_MODES = ["album", "global", "custom", "off"] as const;
/** A song with no album follows Global, so Album isn't offered. */
const LONE_SONG_MODES = ["global", "custom", "off"] as const;

/** A song's equalizer: its album's, the global one, its own, or none. */
export function SongEqualizerScreen({ songId }: { songId: number }) {
  const song = useLibraryQuery({
    key: ["equalizer", "song", songId],
    read: (db) => getSongItems(db, [songId])[0] ?? null,
    reads: CATALOG_TABLES,
    select: (value) => value,
  });
  const global = useGlobalEqualizer().curve;
  const { choice, resolved } = useEqualizerChoices((choices) => ({
    choice: songChoice(choices, songId),
    resolved: resolveForSong(
      { albums: song?.albums ?? [], id: songId },
      { choices, global, preview: null },
    ),
  }));
  const hasAlbum = (song?.albums.length ?? 0) > 0;
  function custom(curve: EqualizerCurve) {
    return { curve, mode: "custom" as const };
  }
  return (
    <EqualizerList>
      <EnabledSection />
      <ModeSection<SongEqualizerMode>
        title={song?.title ?? ""}
        modes={hasAlbum ? SONG_MODES : LONE_SONG_MODES}
        mode={!hasAlbum && choice.mode === "album" ? "global" : choice.mode}
        onChange={(mode) =>
          saveSongEqualizer(songId, {
            curve: choice.curve,
            mode,
            ...(mode === "custom" && choice.curve === null
              ? { curve: resolved.curve }
              : {}),
          })
        }
      />
      <CurveSection
        curve={resolved.curve}
        onPreview={(curve) =>
          setEqualizerPreview({ kind: "song", setting: custom(curve), songId })
        }
        onSave={(curve) => saveSongEqualizer(songId, custom(curve))}
      />
    </EqualizerList>
  );
}
