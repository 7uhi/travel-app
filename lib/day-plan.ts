/** What the plan's two views, the day list and the map, have to agree on. */

const DAY_COLORS = [
  "day-color-0",
  "day-color-1",
  "day-color-2",
  "day-color-3",
  "day-color-4",
  "day-color-5",
  "day-color-6",
];

/**
 * The class that gives a day its color (app/globals.css), counted from 0. With
 * seven, a color only comes back a week later, on the same weekday.
 */
export const dayColor = (index: number) => DAY_COLORS[index % DAY_COLORS.length];

/** "09:40" → 580; no time sorts last. */
export function minutes(time: string | null): number {
  if (!time) return Number.MAX_SAFE_INTEGER;
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

/** Today's place among the days, for a trip that's underway; otherwise the first day. */
export function todayIndex(days: { date: string }[]): number {
  const today = new Date().toISOString().slice(0, 10);
  return Math.max(
    0,
    days.findIndex((day) => day.date.slice(0, 10) === today),
  );
}
