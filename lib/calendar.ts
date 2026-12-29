/**
 * Pure iCalendar (RFC 5545) export of a trip. No I/O: the caller passes `now`.
 *
 * Roam stores the clock time at the destination and no timezone, so timed
 * events are written as "floating" times: 09:40 with no zone attached. Some
 * calendars (Google's among them) read those in the calendar's own zone, so
 * the description repeats the local time.
 */

import { bookingMoments } from "@/lib/bookings";
import { formatTime } from "@/lib/format";
import type { Activity, Booking, TripWithDays } from "@/types";

const MS_PER_DAY = 86_400_000;

/** Activities have no end time; an hour keeps them visible on a calendar. */
const DEFAULT_DURATION = "PT1H";

/** RFC 5545 limits lines to 75 octets, not counting the line break. */
const MAX_LINE_OCTETS = 75;

/**
 * The whole trip as one all-day event, plus one event per activity and per
 * booking start and end: at its time when it has one, all day otherwise. Ids
 * are stable, so importing a newer file can update events instead of repeating
 * them. Null while the trip has no dates.
 */
export function tripToIcs(
  trip: Pick<
    TripWithDays,
    "id" | "title" | "destination" | "startDate" | "endDate" | "days"
  >,
  bookings: Booking[],
  now: Date,
): string | null {
  if (!trip.startDate || !trip.endDate) return null;
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Roam//Trip itinerary//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(trip.title)}`,
    ...event(`trip-${trip.id}`, stamp, [
      ...allDay(trip.startDate, trip.endDate),
      `SUMMARY:${escapeText(trip.title)}`,
      ...optionalText("LOCATION", trip.destination),
    ]),
    ...trip.days.flatMap((day) =>
      day.activities.flatMap((activity) =>
        event(`activity-${activity.id}`, stamp, activityLines(activity, day.date)),
      ),
    ),
    // No confirmation codes: people share calendars more widely than trips.
    ...bookings.flatMap(bookingMoments).flatMap(({ key, date, time, label, booking }) =>
      event(`booking-${key}`, stamp, [
        ...when(date, time),
        `SUMMARY:${escapeText(`${label}: ${booking.title}`)}`,
        ...optionalText("LOCATION", booking.locationName),
        ...optionalText("DESCRIPTION", time && `${time} local time`),
      ]),
    ),
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${foldLine(line)}\r\n`).join("");
}

/** "Lisbon & the Algarve" → "lisbon-the-algarve.ics"; plain ASCII for the header. */
export function icsFilename(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return `${slug || "trip"}.ics`;
}

function event(uid: string, stamp: string, lines: string[]): string[] {
  return ["BEGIN:VEVENT", `UID:${uid}@roam`, `DTSTAMP:${stamp}`, ...lines, "END:VEVENT"];
}

function activityLines(activity: Activity, dayDate: string): string[] {
  const time = activity.time ? formatTime(activity.time) : null;
  const notes = [time && `${time} local time`, activity.description]
    .filter(Boolean)
    .join("\n\n");
  return [
    // The day it's listed under decides the date, as it does on the page.
    ...when(dayDate, time),
    `SUMMARY:${escapeText(activity.title)}`,
    ...optionalText("LOCATION", activity.locationName),
    ...optionalText("DESCRIPTION", notes),
  ];
}

/** A date with an "HH:MM" local time, or all day without one. */
function when(date: string, time: string | null): string[] {
  if (!time) return allDay(date, date);
  return [
    `DTSTART:${icsDate(date)}T${time.replace(":", "")}00`,
    `DURATION:${DEFAULT_DURATION}`,
  ];
}

/** All-day events end on the day after their last one, and don't block time. */
function allDay(firstDay: string, lastDay: string): string[] {
  const end = new Date(Date.parse(lastDay) + MS_PER_DAY).toISOString();
  return [
    `DTSTART;VALUE=DATE:${icsDate(firstDay)}`,
    `DTEND;VALUE=DATE:${icsDate(end)}`,
    "TRANSP:TRANSPARENT",
  ];
}

/** ISO date string → "20260912" */
function icsDate(iso: string): string {
  return iso.slice(0, 10).replaceAll("-", "");
}

function optionalText(name: string, value: string | null): string[] {
  return value ? [`${name}:${escapeText(value)}`] : [];
}

/** Escaping every line break also stops text from adding lines of its own. */
function escapeText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\n/g, "\\n");
}

/** Splits a long line into continuation lines, never inside a character. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  let folded = "";
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (octets + size > MAX_LINE_OCTETS) {
      folded += "\r\n ";
      octets = 1; // the leading space counts
    }
    folded += char;
    octets += size;
  }
  return folded;
}
