import type { ColorValue, ViewProps } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";

interface NativeSheetBackgroundProps extends ViewProps {
  color: ColorValue;
  lowestDetent: number;
}

/** `modules/synq-sheet-background`, or null in a binary built before it. */
const NativeSheetBackground =
  requireOptionalNativeModule("SynqSheetBackground") === null
    ? null
    : requireNativeView<NativeSheetBackgroundProps>("SynqSheetBackground");

/**
 * A sheet's own background, filled in as it rises from its lowest detent to
 * full height (`SheetBackgroundView.swift`): glass below, solid at the top.
 */
export function SheetBackground({
  color,
  lowestDetent,
}: {
  color: ColorValue;
  lowestDetent: number;
}) {
  if (NativeSheetBackground === null) return null;
  return (
    <NativeSheetBackground
      pointerEvents="none"
      style={{ height: 0, position: "absolute", width: 0 }}
      color={color}
      lowestDetent={lowestDetent}
    />
  );
}
