// Every row fits its text at every text size, up to AX5 (docs/ui.md → Text
// size). Lists lay rows out by a height worked out from the text size, never
// measured, so this renders the rows the library and the queue repeat at each
// size iOS offers and checks that each row is as tall as its text needs, and
// that its text scales as an iOS text style.
import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";

import type { SongListItem } from "@synq/db";

import { EQUALIZER_CHOICES_QUERY } from "~/features/equalizer/choices";
import { CollectionRow } from "~/features/library/collection-row";
import { SongRow } from "~/features/library/song-row";
import { QueueRow } from "~/features/player/queue-row";
import { isTextStyle, ROW_TEXT_PADDING, typeScale } from "~/lib/dynamic-type";
import { queryClient } from "~/lib/query-client";
import {
  collectionRowLayout,
  queueRowLayout,
  songRowLayout,
} from "~/lib/row-layout";

/** React Native's font scale at each size, extra small through AX5. */
const FONT_SCALES = [
  0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143,
  3.571,
];

const SONG = {
  addedAt: 1,
  albums: [
    {
      artworkPath: null,
      artworkVersion: null,
      id: 1,
      name: "Northbound",
      track: 3,
    },
  ],
  artists: [{ id: 1, name: "Mara Lind" }],
  artwork: null,
  ownArtwork: null,
  useAlbumArtwork: true,
  durationMs: 200_000,
  filePath: "Songs/Mara Lind - Cold Light.m4a",
  id: 1,
  mimeType: "audio/mp4",
  modifiedSinceExport: false,
  pinnedAt: null,
  title: "A Song With a Long Enough Title to Wrap",
} satisfies SongListItem;

/** The text size each test renders at, as React Native reports it. */
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    fontScale: mockFontScale,
    height: 874,
    scale: 3,
    width: 402,
  }),
}));

/** The height a view's style gives it; the last one wins, as in React Native. */
function heightOf(style: unknown) {
  return [style]
    .flat(Infinity)
    .map((part) =>
      typeof part === "object" && part !== null && "height" in part
        ? part.height
        : undefined,
    )
    .findLast((height) => height !== undefined);
}

async function renderRow(row: ReactElement) {
  const rendered = await render(
    <QueryClientProvider client={queryClient}>{row}</QueryClientProvider>,
  );
  // Every host view the row draws, depth first.
  const nodes = rendered.container.queryAll(() => true);
  return {
    /** Whether a view in the row is exactly `height` tall. */
    hasHeight: (height: number) =>
      nodes.some((node) => heightOf(node.props.style) === height),
    /** The text the row draws, top to bottom, as its style and lines. */
    lines: nodes
      .filter((node) => node.type === "Text")
      .map((node) => ({
        lines: Number(node.props.numberOfLines ?? 1),
        style: isTextStyle(node.props.dynamicTypeRamp)
          ? node.props.dynamicTypeRamp
          : undefined,
      })),
  };
}

beforeEach(() => {
  queryClient.setQueryData(EQUALIZER_CHOICES_QUERY, {
    albums: new Map(),
    songs: new Map(),
  });
  queryClient.setQueryData(["library", "liked-ids"], []);
});

const ROWS = [
  {
    layout: songRowLayout,
    name: "song row",
    row: () => <SongRow song={SONG} onPress={() => undefined} />,
  },
  {
    layout: queueRowLayout,
    name: "queue row",
    row: () => <QueueRow song={SONG} />,
  },
  {
    layout: collectionRowLayout,
    name: "collection row",
    row: () => (
      <CollectionRow
        artwork={null}
        placeholder="album"
        name="An Album With a Long Name"
        detail="Mara Lind · 2021"
        menu={[]}
        onPress={() => undefined}
      />
    ),
  },
];

describe.each(ROWS)("a $name", ({ layout, row }) => {
  test.each(FONT_SCALES)(
    "fits its text at font scale %f",
    async (fontScale) => {
      mockFontScale = fontScale;
      const scale = typeScale(fontScale);
      const { height } = layout(scale);
      const drawn = await renderRow(row());
      const { lines } = drawn;
      // Its title and detail, each scaling as an iOS text style.
      expect(lines.length).toBeGreaterThanOrEqual(2);
      const needed =
        lines.reduce((sum, text) => {
          expect(text.style).toBeDefined();
          return sum + scale.lineHeight(text.style ?? "body", text.lines);
        }, 0) +
        2 * ROW_TEXT_PADDING;
      expect(height).toBeGreaterThanOrEqual(needed);
      expect(drawn.hasHeight(height)).toBe(true);
      // At the accessibility sizes, the title wraps rather than truncating.
      expect(lines[0]?.lines).toBe(scale.accessibility ? 2 : 1);
    },
  );
});

test("row heights at the default size are the ones the lists had", () => {
  const scale = typeScale(1);
  expect(songRowLayout(scale).height).toBe(64);
  expect(queueRowLayout(scale).height).toBe(60);
  expect(collectionRowLayout(scale).height).toBe(72);
});
