/**
 * A stack's state with only its first screen, or null when that's all it
 * has already.
 */
export function rootOnly<State extends { index: number; routes: unknown[] }>(
  state: State,
) {
  if (state.routes.length <= 1) return null;
  return { ...state, index: 0, routes: state.routes.slice(0, 1) };
}
