"use server";

import { Prisma } from "../generated/prisma/client";
import { revalidatePath } from "next/cache";

import { fail, type ActionResult } from "@/lib/action-result";
import { isJourney, sortBookings, visibleBookings } from "@/lib/bookings";
import { parseUtcDate } from "@/lib/dates";
import { parseLink } from "@/lib/links";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/report-error";
import { bookingInputSchema, INVALID_INPUT, parseInput } from "@/lib/schemas";
import { currentUserId } from "@/lib/session";
import { pickedSpot } from "@/lib/trip-map";
import type { Booking, BookingInput, TripRole } from "@/types";

const MAX_TITLE_LENGTH = 80;
const MAX_CODE_LENGTH = 40;
const MAX_LOCATION_LENGTH = 80;
const MAX_ENDPOINT_LENGTH = 40;
const MAX_NOTES_LENGTH = 500;
/** Counts what one member can see: the shared bookings and their own. */
const MAX_BOOKINGS = 200;

/** The column is Decimal(12,2). */
const MAX_COST = 1e10;

const DAY_MS = 86_400_000;

const BOOKING_INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  expense: { select: { amountCents: true } },
} satisfies Prisma.BookingInclude;

/**
 * Lists a trip's bookings by date: the shared ones and the caller's private
 * ones. Other members' private bookings are never returned.
 */
export async function getBookings(tripId: string): Promise<ActionResult<Booking[]>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (!tripId) return fail("Trip id is required.");

  try {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, members: { some: { userId } } },
      select: {
        bookings: {
          where: visibleBookings(userId),
          include: BOOKING_INCLUDE,
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!trip) return fail("Trip not found.");
    return { success: true, data: sortBookings(trip.bookings.map(serializeBooking)) };
  } catch (error) {
    reportError("getBookings", error);
    return fail("Failed to load bookings. Please try again.");
  }
}

/**
 * Adds a booking. Shared ones require OWNER or EDITOR membership; any member
 * may add a private one, which only they can see.
 */
export async function addBooking(
  tripId: string,
  input: BookingInput,
): Promise<ActionResult<{ id: string }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to edit this trip.");
  if (!tripId) return fail("Trip id is required.");
  const parsed = parseBooking(input);
  if ("error" in parsed) return fail(parsed.error);
  const { isPrivate, data } = parsed;

  try {
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        members: { where: { userId }, select: { role: true } },
        _count: { select: { bookings: { where: visibleBookings(userId) } } },
      },
    });
    const role = trip?.members[0]?.role;
    // Non-members get the same answer as a missing trip: no existence leaks.
    if (!trip || !role) return fail("Trip not found.");
    if (!isPrivate && role === "VIEWER") {
      return fail("Viewers can only add bookings for themselves.");
    }
    if (trip._count.bookings >= MAX_BOOKINGS) {
      return fail("This trip has a lot of bookings already. Delete an old one first.");
    }

    const booking = await prisma.booking.create({
      data: { ...data, tripId, createdById: userId, ownerId: isPrivate ? userId : null },
      select: { id: true },
    });
    revalidateBookings(tripId);
    return { success: true, data: booking };
  } catch (error) {
    reportError("addBooking", error);
    return fail("Failed to add the booking. Please try again.");
  }
}

/**
 * Edits a booking. Sharing a private one requires OWNER or EDITOR membership,
 * and only the person who added a shared one can make it private: otherwise an
 * editor could take the group's booking for themselves.
 */
export async function updateBooking(
  bookingId: string,
  input: BookingInput,
): Promise<ActionResult<{ id: string }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to edit this trip.");
  const parsed = parseBooking(input);
  if ("error" in parsed) return fail(parsed.error);
  const { isPrivate, data } = parsed;

  try {
    const gate = await bookingEditGate(bookingId, userId);
    if ("error" in gate) return fail(gate.error);
    if (gate.isPrivate && !isPrivate && gate.role === "VIEWER") {
      return fail("Viewers can only add bookings for themselves.");
    }
    if (!gate.isPrivate && isPrivate && gate.createdById !== userId) {
      return fail("Only the person who added this booking can make it private.");
    }

    // Matching the owner again keeps an edit from reaching a booking that was
    // made private since the check.
    const { count } = await prisma.booking.updateMany({
      where: { id: bookingId, ownerId: gate.isPrivate ? userId : null },
      data: { ...data, ownerId: isPrivate ? userId : null },
    });
    if (count === 0) return fail("Booking not found.");
    revalidateBookings(gate.tripId);
    return { success: true, data: { id: bookingId } };
  } catch (error) {
    reportError("updateBooking", error);
    return fail("Failed to save the booking. Please try again.");
  }
}

/** Deletes a booking: a shared one as OWNER or EDITOR, a private one as its owner. */
export async function deleteBooking(
  bookingId: string,
): Promise<ActionResult<{ id: string }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to edit this trip.");

  try {
    const gate = await bookingEditGate(bookingId, userId);
    if ("error" in gate) return fail(gate.error);
    const { count } = await prisma.booking.deleteMany({
      where: { id: bookingId, ownerId: gate.isPrivate ? userId : null },
    });
    if (count === 0) return fail("Booking not found.");
    revalidateBookings(gate.tripId);
    return { success: true, data: { id: bookingId } };
  } catch (error) {
    reportError("deleteBooking", error);
    return fail("Failed to delete the booking. Please try again.");
  }
}

/* ------------------------------------------------------------------ */
/* Helpers (module-private: "use server" files may only export          */
/* async functions and types)                                           */
/* ------------------------------------------------------------------ */

function revalidateBookings(tripId: string): void {
  revalidatePath(`/trips/${tripId}`);
  revalidatePath(`/trips/${tripId}/bookings`);
  revalidatePath(`/trips/${tripId}/expenses`);
}

/**
 * Checks the caller may edit a booking. Missing ones, other trips', and other
 * members' private ones all get the same answer: no existence leaks.
 */
async function bookingEditGate(
  bookingId: string,
  userId: string,
): Promise<
  | { tripId: string; role: TripRole; isPrivate: boolean; createdById: string | null }
  | { error: string }
> {
  if (typeof bookingId !== "string" || !bookingId) return { error: "Booking id is required." };
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, ...visibleBookings(userId) },
    select: {
      tripId: true,
      ownerId: true,
      createdById: true,
      trip: { select: { members: { where: { userId }, select: { role: true } } } },
    },
  });
  const role = booking?.trip.members[0]?.role;
  if (!booking || !role) return { error: "Booking not found." };
  const isPrivate = booking.ownerId !== null;
  if (!isPrivate && role === "VIEWER") {
    return { error: "You don't have permission to edit this trip." };
  }
  return { tripId: booking.tripId, role, isPrivate, createdById: booking.createdById };
}

/** Validates BookingInput and normalizes it for Prisma writes. */
function parseBooking(input: BookingInput) {
  const data = parseInput(bookingInputSchema, input);
  if (!data) return { error: INVALID_INPUT };

  const clean = (value: string | null | undefined) => value?.trim() || null;
  const title = clean(data.title);
  const confirmationCode = clean(data.confirmationCode);
  const locationName = clean(data.locationName);
  const endpoint = (value: string | null | undefined) => {
    const place = isJourney(data.type) ? clean(value) : null;
    // "lis" is how people type an airport code, not how they want to read it.
    return data.type === "FLIGHT" && /^[a-z]{3}$/i.test(place ?? "") ? place!.toUpperCase() : place;
  };
  const fromPlace = endpoint(data.fromPlace);
  const toPlace = endpoint(data.toPlace);
  const notes = clean(data.notes);
  if (!title) return { error: "Give the booking a title." };
  for (const [label, value, max] of [
    ["Title", title, MAX_TITLE_LENGTH],
    ["Confirmation number", confirmationCode, MAX_CODE_LENGTH],
    ["From", fromPlace, MAX_ENDPOINT_LENGTH],
    ["To", toPlace, MAX_ENDPOINT_LENGTH],
    ["Location", locationName, MAX_LOCATION_LENGTH],
    ["Notes", notes, MAX_NOTES_LENGTH],
  ] as const) {
    if (value && value.length > max) {
      return { error: `${label} must be ${max} characters or fewer.` };
    }
  }

  const start = parseEnd(data.startDate, data.startTime);
  if ("error" in start) return start;
  const end = parseEnd(data.endDate, data.endTime);
  if ("error" in end) return end;
  if (start.date && end.date) {
    // A flight east across the date line can land on the day before it left.
    const earliest = start.date.getTime() - (data.type === "FLIGHT" ? DAY_MS : 0);
    if (end.date.getTime() < earliest) return { error: "The end is before the start." };
  }

  const cost = data.cost == null ? null : Math.round(data.cost * 100) / 100;
  if (cost !== null && !(cost >= 0)) return { error: "Cost must be a non-negative number." };
  if (cost !== null && cost >= MAX_COST) return { error: "Cost is too large." };

  const link = parseLink(data.link);
  if ("error" in link) return link;

  return {
    isPrivate: data.isPrivate,
    data: {
      type: data.type,
      title,
      confirmationCode,
      startDate: start.date,
      startTime: start.time,
      endDate: end.date,
      endTime: end.time,
      fromPlace,
      toPlace,
      locationName,
      ...pickedSpot(locationName, data.locationSpot),
      link: link.link,
      notes,
      cost,
    },
  };
}

function parseEnd(
  dateText: string | null | undefined,
  timeText: string | null | undefined,
): { date: Date | null; time: string | null } | { error: string } {
  const time = timeText || null;
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Pick a valid time." };
  if (!dateText) return time ? { error: "Pick a day to go with the time." } : { date: null, time };
  const date = parseUtcDate(dateText);
  return date ? { date, time } : { error: "Pick a valid day." };
}

function serializeBooking(
  booking: Prisma.BookingGetPayload<{ include: typeof BOOKING_INCLUDE }>,
): Booking {
  const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
  return {
    id: booking.id,
    tripId: booking.tripId,
    type: booking.type,
    title: booking.title,
    confirmationCode: booking.confirmationCode,
    startDate: day(booking.startDate),
    startTime: booking.startTime,
    endDate: day(booking.endDate),
    endTime: booking.endTime,
    fromPlace: booking.fromPlace,
    toPlace: booking.toPlace,
    locationName: booking.locationName,
    link: booking.link,
    notes: booking.notes,
    cost: booking.cost?.toNumber() ?? null,
    expenseCents: booking.expense?.amountCents ?? null,
    isPrivate: booking.ownerId !== null,
    createdBy: booking.createdBy,
  };
}
