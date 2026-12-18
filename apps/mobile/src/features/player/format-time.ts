/** `3:07`, or `1:02:07` past an hour, as the player shows times. */
export function formatTime(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

function count(n: number, unit: string) {
  return `${String(n)} ${unit}${n === 1 ? "" : "s"}`;
}

/** A time as VoiceOver says it: "3 minutes 7 seconds", "1 hour 2 minutes". */
export function spokenTime(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts = [
    ...(hours > 0 ? [count(hours, "hour")] : []),
    ...(minutes > 0 ? [count(minutes, "minute")] : []),
    ...(seconds > 0 || total === 0 ? [count(seconds, "second")] : []),
  ];
  return parts.join(" ");
}

/**
 * The timeline's value for VoiceOver, where it is of how long:
 * "26 seconds of 3 minutes 45 seconds".
 */
export function spokenPosition(positionMs: number, durationMs: number) {
  const position = spokenTime(positionMs);
  return durationMs > 0 ? `${position} of ${spokenTime(durationMs)}` : position;
}
