import type { Booking, BookingType } from "@/types";

interface TypeText {
  name: string;
  /** What its two ends are called. */
  start: string;
  end: string;
  titleExample: string;
}

export const BOOKING_TYPES: Record<BookingType, TypeText> = {
  FLIGHT: { name: "Flight", start: "Departs", end: "Arrives", titleExample: "Flight to Lisbon" },
  TRAIN: { name: "Train or bus", start: "Departs", end: "Arrives", titleExample: "Train to Porto" },
  STAY: { name: "Stay", start: "Check in", end: "Check out", titleExample: "Hotel name" },
  CAR: { name: "Car", start: "Pick up", end: "Return", titleExample: "Rental company" },
  FOOD: { name: "Restaurant", start: "Table", end: "Ends", titleExample: "Restaurant name" },
  OTHER: { name: "Other", start: "Starts", end: "Ends", titleExample: "Museum tickets" },
};

/** One end of a booking on the calendar day it happens. */
export interface BookingMoment {
  key: string;
  /** "YYYY-MM-DD" */
  date: string;
  time: string | null;
  label: string;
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
      booking,
    });
  }
  if (booking.endDate && (booking.endDate !== booking.startDate || booking.endTime)) {
    moments.push({
      key: `${booking.id}-end`,
      date: booking.endDate,
      time: booking.endTime,
      label: end,
      booking,
    });
  }
  return moments;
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
