import { formatCents, formatDateRange } from "@/lib/format";
import { tripStatus } from "@/lib/trip-status";
import type { TripHeaderData } from "@/types";

const MS_PER_DAY = 86_400_000;

export type TripTab =
  | "plan"
  | "bookings"
  | "ideas"
  | "expenses"
  | "packing"
  | "preferences";

/** "2 flights", "1 stay"; nothing for none. */
const count = (n: number, one: string, many = `${one}s`) =>
  n === 0 ? null : `${n} ${n === 1 ? one : many}`;

/** The short line under each section's name: where that part of the trip stands. */
export function sectionStatus(trip: TripHeaderData): Record<TripTab, string> | null {
  const { sections } = trip;
  if (!sections) return null;
  const { bookings, balanceCents, packing } = sections;
  const polls = count(sections.pollsToVote.length, "poll");
  const booked = [
    count(bookings.flights, "flight"),
    count(bookings.stays, "stay"),
    bookings.flights + bookings.stays === 0
      ? count(bookings.other, "booking")
      : count(bookings.other, "other", "others"),
  ].filter(Boolean);
  const money = formatCents(Math.abs(balanceCents), trip.currency);
  return {
    plan: trip.startDate
      ? (count(trip.activityCount, "activity", "activities") ?? "Nothing yet")
      : "Picking dates",
    bookings: booked.join(", ") || "Nothing yet",
    ideas: polls ? `${polls} to vote on` : (count(sections.ideaCount, "idea") ?? "Nothing yet"),
    expenses:
      balanceCents < 0
        ? `You owe ${money}`
        : balanceCents > 0
          ? `You're owed ${money}`
          : trip.spentCents
            ? "You're settled up"
            : "Nothing yet",
    packing: packing.total === 0 ? "Nothing yet" : `${packing.packed} of ${packing.total} packed`,
    preferences: `${sections.answeredCount} of ${trip.memberCount} answered`,
  };
}

/** "Jun 1 – 4, 2030, in 45 days", or the window the group is picking from. */
export function tripWhen(trip: TripHeaderData, now: number = Date.now()): string {
  if (!trip.startDate || !trip.endDate) {
    const length = trip.durationDays ? `, about ${count(trip.durationDays, "day")}` : "";
    return trip.windowStart && trip.windowEnd
      ? `Sometime ${formatDateRange(trip.windowStart, trip.windowEnd)}${length}`
      : "Dates not set";
  }
  const range = formatDateRange(trip.startDate, trip.endDate);
  const start = Date.parse(trip.startDate);
  switch (tripStatus(trip.startDate, trip.endDate, now)) {
    case "upcoming":
      return `${range}, in ${count(Math.ceil((start - now) / MS_PER_DAY), "day")}`;
    case "ongoing":
      return `${range}, day ${Math.floor((now - start) / MS_PER_DAY) + 1} of ${trip.dayCount}`;
    default:
      return range;
  }
}

/**
 * Itinerary figures for the trip header, summed the same way wherever they're
 * computed. Costs are added in whole cents so a long list of decimal activity
 * costs can't drift (0.1 + 0.2), and getTripHeader's cost-only query and a
 * fully loaded itinerary always agree.
 */

export interface ItineraryTotals {
  dayCount: number;
  /** Days with at least one activity. */
  plannedDayCount: number;
  activityCount: number;
  /** What the activities and bookings cost, in currency units. */
  plannedCost: number;
}

/** A shared booking's cost, and what the expense logged for it came to. */
export interface BookingCost {
  cost: number | null;
  expenseCents: number | null;
}

export function itineraryTotals(
  days: { activities: { cost: number | null }[] }[],
  bookings: BookingCost[] = [],
): ItineraryTotals {
  let plannedDayCount = 0;
  let activityCount = 0;
  let plannedCents = 0;
  for (const day of days) {
    if (day.activities.length > 0) plannedDayCount += 1;
    activityCount += day.activities.length;
    for (const activity of day.activities) {
      plannedCents += Math.round((activity.cost ?? 0) * 100);
    }
  }
  for (const { cost, expenseCents } of bookings) {
    // One cost, not two. The larger, so that neither a deposit nor a price
    // that went up makes the trip look cheaper than it is.
    plannedCents += Math.max(Math.round((cost ?? 0) * 100), expenseCents ?? 0);
  }
  return {
    dayCount: days.length,
    plannedDayCount,
    activityCount,
    plannedCost: plannedCents / 100,
  };
}
