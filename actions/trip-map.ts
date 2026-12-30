"use server";

import { fail, type ActionResult } from "@/lib/action-result";
import { visibleBookings } from "@/lib/bookings";
import { arePlaceSuggestionsEnabled, LOCATE_LOOKUPS, locatePlace, takeLookup } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/report-error";
import { currentUserId } from "@/lib/session";
import { mapRows, toTripMap, waitingQueries } from "@/lib/trip-map";
import type { TripMap } from "@/types";

/** Geoapify's free plan allows five requests a second; one is for the destination. */
const PLACES_PER_CALL = 4 / LOCATE_LOOKUPS;

const LOCATED = {
  id: true,
  title: true,
  locationName: true,
  latitude: true,
  longitude: true,
  mapQuery: true,
} as const;

async function findRows(tripId: string, userId: string) {
  const trip = await prisma.trip.findFirst({
    where: { id: tripId, members: { some: { userId } } },
    select: {
      destination: true,
      days: {
        orderBy: { date: "asc" },
        select: {
          date: true,
          activities: {
            // The day list's order (actions/trip.ts), so the numbers agree.
            orderBy: [{ time: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
            select: { ...LOCATED, time: true },
          },
        },
      },
      bookings: {
        where: visibleBookings(userId),
        orderBy: { createdAt: "asc" },
        select: { ...LOCATED, type: true, startDate: true, startTime: true, endDate: true },
      },
    },
  });
  return trip && { destination: trip.destination, rows: mapRows(trip) };
}

/** The trip's places, with a spot on the map for those looked up already. */
export async function getTripMap(tripId: string): Promise<ActionResult<TripMap>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (typeof tripId !== "string" || !tripId) return fail("Trip id is required.");
  try {
    const trip = await findRows(tripId, userId);
    if (!trip) return fail("Trip not found.");
    return { success: true, data: toTripMap(trip.rows) };
  } catch (error) {
    reportError("getTripMap", error);
    return fail("Failed to load the map. Please try again.");
  }
}

/**
 * Looks up a few of the places without a spot and remembers the answers, for
 * whoever opens the map next. Any member may: it only follows from what the
 * trip says already. The map calls it until none are waiting.
 */
export async function locateTripPlaces(tripId: string): Promise<ActionResult<TripMap>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (typeof tripId !== "string" || !tripId) return fail("Trip id is required.");
  if (!arePlaceSuggestionsEnabled()) return fail("Places can't be looked up.");
  try {
    const trip = await findRows(tripId, userId);
    if (!trip) return fail("Trip not found.");
    const queries = waitingQueries(trip.rows).slice(0, PLACES_PER_CALL);
    if (queries.length > 0 && !takeLookup(userId, queries.length * LOCATE_LOOKUPS)) {
      return fail("Too many places looked up today.");
    }

    const found = await Promise.allSettled(
      queries.map(async (query) => {
        const position = await locatePlace(query, trip.destination ?? "");
        const ids = trip.rows
          .filter((row) => row.waiting && row.query === query)
          .map((row) => row.id);
        const data = {
          longitude: position?.[0] ?? null,
          latitude: position?.[1] ?? null,
          mapQuery: query,
        };
        const where = { id: { in: ids } };
        await prisma.activity.updateMany({ where, data });
        await prisma.booking.updateMany({ where, data });
      }),
    );
    const failure = found.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;

    return getTripMap(tripId);
  } catch (error) {
    reportError("locateTripPlaces", error);
    return fail("Failed to look up places. Please try again.");
  }
}
