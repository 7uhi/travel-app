import type { Booking, Trip, TripDayWithActivities } from "@/types";

/**
 * Trips kept on the device, so they can be read without internet. They live in
 * the browser's Cache Storage: the server's answer for each trip, by its URL.
 * public/sw.js shows /offline when a page can't load, and that reads them.
 */

export interface SavedTrip
  extends Pick<Trip, "id" | "title" | "destination" | "startDate" | "endDate" | "currency"> {
  /** Whose copy it is, as private bookings are in it. */
  userId: string;
  savedAt: string;
  days: TripDayWithActivities[];
  bookings: Booking[];
}

/** Change the number when SavedTrip changes, so that old copies aren't read. */
const CACHE = "saved-trips-1";

const urlOf = (tripId: string) => `/api/trips/${encodeURIComponent(tripId)}/saved`;

/** Saves the trip as it is now, or drops the copy of one this person can't see anymore. */
export async function saveTrip(tripId: string, signal: AbortSignal): Promise<void> {
  const response = await fetch(urlOf(tripId), { signal });
  if (response.status === 401) return forgetTrips();
  const cache = await caches.open(CACHE);
  if (response.status === 404) {
    await cache.delete(urlOf(tripId));
    return;
  }
  if (!response.ok) return;

  const copy = response.clone();
  const { userId }: SavedTrip = await response.json();
  const others = (await savedTrips()).filter((trip) => trip.userId !== userId);
  await Promise.all(others.map((trip) => cache.delete(urlOf(trip.id))));
  if (!signal.aborted) await cache.put(urlOf(tripId), copy);
}

export async function savedTrips(): Promise<SavedTrip[]> {
  const cache = await caches.open(CACHE);
  const responses = await cache.matchAll();
  return Promise.all(responses.map((response) => response.json()));
}

/** Drops the copies of trips that were deleted, or that this person left. */
export async function keepOnlyTrips(tripIds: string[]): Promise<void> {
  const gone = (await savedTrips()).filter((trip) => !tripIds.includes(trip.id));
  const cache = await caches.open(CACHE);
  await Promise.all(gone.map((trip) => cache.delete(urlOf(trip.id))));
}

export async function forgetTrips(): Promise<void> {
  await caches.delete(CACHE);
}
