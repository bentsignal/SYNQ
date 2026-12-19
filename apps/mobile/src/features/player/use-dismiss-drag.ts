import { useWindowDimensions } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useRouter } from "expo-router";

/** A drag this far down the screen, or a flick, closes the player. */
const CLOSE_SHARE = 0.2;
const CLOSE_VELOCITY = 800;
/** Downward travel before the drag takes over from what's under the finger. */
const ACTIVATE = 12;
/** Sideways travel that leaves the touch to the sliders under it. */
const SIDEWAYS = 12;
const SETTLE = { damping: 30, mass: 1, stiffness: 300 };
const SLIDE_OFF = { duration: 240, easing: Easing.out(Easing.cubic) };
/** Like a sheet's, rounding in as the drag starts. */
const CORNER_RADIUS = 40;

/**
 * Swipe down to close the full-screen player, as a sheet does: the player
 * follows the finger over the screen under it, then slides off or springs
 * back. It's off the screen before the route goes, so the modal's own
 * closing animation has nothing left to show.
 */
export function useDismissDrag() {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const offset = useSharedValue(0);
  const gesture = Gesture.Pan()
    .activeOffsetY(ACTIVATE)
    .failOffsetX([-SIDEWAYS, SIDEWAYS])
    .onUpdate((event) => {
      offset.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      if (
        event.translationY > height * CLOSE_SHARE ||
        event.velocityY > CLOSE_VELOCITY
      ) {
        offset.set(
          withTiming(height, SLIDE_OFF, (finished) => {
            if (finished === true) scheduleOnRN(router.back);
          }),
        );
      } else {
        offset.set(withSpring(0, SETTLE));
      }
    });
  const style = useAnimatedStyle(() => ({
    borderRadius: interpolate(
      offset.get(),
      [0, CORNER_RADIUS],
      [0, CORNER_RADIUS],
      "clamp",
    ),
    transform: [{ translateY: offset.get() }],
  }));
  return { gesture, style };
}
