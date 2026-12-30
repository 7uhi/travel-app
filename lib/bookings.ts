import type { Prisma } from "../generated/prisma/client";
import type { Booking, BookingType } from "@/types";

/** The bookings a trip member may see: shared ones, and their own private ones. */
export const visibleBookings = (userId: string) =>
  ({ OR: [{ ownerId: null }, { ownerId: userId }] }) satisfies Prisma.BookingWhereInput;

interface TypeText {
  name: string;
  /** What its two ends are called. */
  start: string;
  end: string;
  titleExample: string;
}

export const BOOKING_TYPES: Record<BookingType, TypeText> = {
  FLIGHT: { name: "Flight", start: "Departs", end: "Arrives", titleExample: "TP 202" },
  TRAIN: { name: "Train or bus", start: "Departs", end: "Arrives", titleExample: "Train to Porto" },
  STAY: { name: "Stay", start: "Check in", end: "Check out", titleExample: "Hotel name" },
  CAR: { name: "Car", start: "Pick up", end: "Return", titleExample: "Rental company" },
  FOOD: { name: "Restaurant", start: "Table", end: "Ends", titleExample: "Restaurant name" },
  OTHER: { name: "Other", start: "Starts", end: "Ends", titleExample: "Museum tickets" },
};

/** Bookings that go from one place to another. */
export const isJourney = (type: BookingType): boolean => type === "FLIGHT" || type === "TRAIN";

/** One end of a booking on the calendar day it happens. */
export interface BookingMoment {
  key: string;
  /** "YYYY-MM-DD" */
  date: string;
  time: string | null;
  label: string;
  /** Where it happens: this end of a journey, or the booking's location. */
  place: string | null;
  booking: Booking;
}

/**
 * A booking's dated ends. An end on the start's day without a time of its own
 * adds nothing, so it's left out.
 */
export function bookingMoments(booking: Booking): BookingMoment[] {
  const { start, end } = BOOKING_TYPES[booking.type];
  const moments: BookingMoment[] = [];
  if (booking.startDate) {
    moments.push({
      key: `${booking.id}-start`,
      date: booking.startDate,
      time: booking.startTime,
      label: start,
      place: booking.fromPlace ?? booking.locationName,
      booking,
    });
  }
  if (booking.endDate && (booking.endDate !== booking.startDate || booking.endTime)) {
    moments.push({
      key: `${booking.id}-end`,
      date: booking.endDate,
      time: booking.endTime,
      label: end,
      place: booking.toPlace ?? booking.locationName,
      booking,
    });
  }
  return moments;
}

/** What one day of the plan shows for a booking. */
export type BookingStop =
  | { kind: "moment"; key: string; time: string | null; moment: BookingMoment }
  /** Both ends of a flight or train on one card. */
  | { kind: "journey"; key: string; time: string | null; booking: Booking };

/**
 * Sorts bookings onto the trip's days ("YYYY-MM-DD"). A flight or train that
 * says where it leaves from and goes to gets one card, on the first of its
 * days that is part of the trip: an overnight flight out usually leaves before
 * the trip's first day. Landing on a later day still gets its own line.
 */
export function bookingStops(bookings: Booking[], days: string[]): Map<string, BookingStop[]> {
  const stops = new Map<string, BookingStop[]>(days.map((day) => [day, []]));
  for (const booking of bookings) {
    const moments = bookingMoments(booking).filter((moment) => stops.has(moment.date));
    const card = isJourney(booking.type) && booking.fromPlace && booking.toPlace ? moments[0] : null;
    if (card) {
      stops.get(card.date)!.push({ kind: "journey", key: card.key, time: card.time, booking });
    }
    for (const moment of moments) {
      if (card?.date === moment.date) continue;
      stops.get(moment.date)!.push({ kind: "moment", key: moment.key, time: moment.time, moment });
    }
  }
  return stops;
}

/** By start (or end, if that's all there is); bookings without a date go last. */
export function sortBookings(bookings: Booking[]): Booking[] {
  const key = (b: Booking) =>
    b.startDate
      ? `${b.startDate} ${b.startTime ?? "~"}`
      : b.endDate
        ? `${b.endDate} ${b.endTime ?? "~"}`
        : "~";
  // Plain comparison: "~" comes after every digit, which locales don't promise.
  return [...bookings].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}
