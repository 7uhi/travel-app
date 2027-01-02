/** Sent on `window` when someone changed the trip that's open. */
export const TRIP_CHANGED = "roam:trip-changed";

const MINUTE = 60_000;

/**
 * How long to wait before looking for changes again, by how long the page has
 * been left alone. Null: not until someone's back, so a forgotten tab stops asking.
 */
export function nextCheckIn(idleMs: number): number | null {
  if (idleMs < 5 * MINUTE) return 10_000;
  if (idleMs < 60 * MINUTE) return MINUTE;
  return null;
}
