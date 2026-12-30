import { describe, expect, it } from "vitest";

import type { Activity, Booking } from "@/types";

import { icsFilename, tripToIcs } from "./calendar";

const NOW = new Date("2026-08-01T12:30:45.678Z");
const T = "2026-01-01T00:00:00.000Z";

function activity(data: Partial<Activity>): Activity {
  return {
    id: "a1",
    title: "Tram 28",
    description: null,
    time: null,
    locationName: null,
    latitude: null,
    longitude: null,
    cost: null,
    type: null,
    tripDayId: "d1",
    createdAt: T,
    updatedAt: T,
    ...data,
  };
}

function trip(activities: Activity[] = []) {
  return {
    id: "t1",
    title: "Lisbon",
    destination: "Lisbon, Portugal" as string | null,
    startDate: "2026-09-29T00:00:00.000Z" as string | null,
    endDate: "2026-09-30T00:00:00.000Z" as string | null,
    days: [
      {
        id: "d1",
        date: "2026-09-30T00:00:00.000Z",
        tripId: "t1",
        createdAt: T,
        updatedAt: T,
        activities,
      },
    ],
  };
}

/** Undoes line folding, then returns the lines of the nth event. */
function eventLines(ics: string, n: number): string[] {
  const events = ics.replaceAll("\r\n ", "").split("BEGIN:VEVENT\r\n").slice(1);
  return events[n].split("END:VEVENT")[0].trimEnd().split("\r\n");
}

describe("tripToIcs", () => {
  it("is null while the trip has no dates", () => {
    expect(tripToIcs({ ...trip(), startDate: null, endDate: null }, [], NOW)).toBeNull();
  });

  it("writes the trip as an all-day event ending the day after its last day", () => {
    expect(eventLines(tripToIcs(trip(), [], NOW)!, 0)).toEqual([
      "UID:trip-t1@roam",
      "DTSTAMP:20260801T123045Z",
      "DTSTART;VALUE=DATE:20260929",
      "DTEND;VALUE=DATE:20261001",
      "TRANSP:TRANSPARENT",
      "SUMMARY:Lisbon",
      "LOCATION:Lisbon\\, Portugal",
    ]);
  });

  it("writes a timed activity at its local time, with no timezone", () => {
    const ics = tripToIcs(
      trip([
        activity({
          time: "2026-09-30T09:40:00.000Z",
          locationName: "Martim Moniz",
          description: "Sit on the left",
        }),
      ]), [],
      NOW,
    )!;

    expect(eventLines(ics, 1)).toEqual([
      "UID:activity-a1@roam",
      "DTSTAMP:20260801T123045Z",
      "DTSTART:20260930T094000",
      "DURATION:PT1H",
      "SUMMARY:Tram 28",
      "LOCATION:Martim Moniz",
      "DESCRIPTION:09:40 local time\\n\\nSit on the left",
    ]);
  });

  it("writes an activity without a time as an all-day event", () => {
    const lines = eventLines(tripToIcs(trip([activity({})]), [], NOW)!, 1);

    expect(lines).toContain("DTSTART;VALUE=DATE:20260930");
    expect(lines).toContain("DTEND;VALUE=DATE:20261001");
    expect(lines.some((line) => line.startsWith("DESCRIPTION"))).toBe(false);
  });

  it("escapes text so it can't add lines or properties", () => {
    const ics = tripToIcs(
      trip([activity({ title: "a;b,c\\d\r\nEND:VCALENDAR\rX:1\nY:\u00072" })]), [],
      NOW,
    )!;

    expect(eventLines(ics, 1)).toContain(
      "SUMMARY:a\\;b\\,c\\\\d\\nEND:VCALENDAR\\nX:1\\nY: 2",
    );
    expect(ics.match(/^END:VCALENDAR\r$/gm)).toHaveLength(1);
  });

  it("folds lines at 75 octets without splitting a character", () => {
    const title = "🏖️ Praia com pastéis ".repeat(12).trim();
    const ics = tripToIcs(trip([activity({ title })]), [], NOW)!;

    for (const line of ics.split("\r\n")) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    }
    expect(eventLines(ics, 1)).toContain(`SUMMARY:${title}`);
  });
});

describe("bookings in the calendar", () => {
  it("adds an event for each end, without the confirmation code", () => {
    const stay: Booking = {
      id: "b1",
      tripId: "t1",
      type: "STAY",
      title: "Casa Azul",
      confirmationCode: "SECRET1",
      startDate: "2026-09-29",
      startTime: "15:00",
      endDate: "2026-09-30",
      endTime: null,
      fromPlace: null,
      toPlace: null,
      locationName: "Rua Augusta 1",
      link: null,
      notes: null,
      cost: null,
      expenseCents: null,
      isPrivate: false,
      createdBy: null,
    };
    const ics = tripToIcs(trip(), [stay], NOW)!;
    expect(eventLines(ics, 1)).toEqual([
      "UID:booking-b1-start@roam",
      "DTSTAMP:20260801T123045Z",
      "DTSTART:20260929T150000",
      "DURATION:PT1H",
      "SUMMARY:Check in: Casa Azul",
      "LOCATION:Rua Augusta 1",
      "DESCRIPTION:15:00 local time",
    ]);
    expect(eventLines(ics, 2)).toContain("DTSTART;VALUE=DATE:20260930");
    expect(ics).not.toContain("SECRET1");

    const flight: Booking = { ...stay, type: "FLIGHT", locationName: null, fromPlace: "EWR", toPlace: "LIS" };
    const flightIcs = tripToIcs(trip(), [flight], NOW)!;
    expect(eventLines(flightIcs, 1)).toContain("LOCATION:EWR");
    expect(eventLines(flightIcs, 2)).toContain("LOCATION:LIS");
  });
});

describe("icsFilename", () => {
  it.each([
    ["Lisbon & the Algarve", "lisbon-the-algarve.ics"],
    ["São Paulo", "sao-paulo.ics"],
    ['a"\r\nb', "a-b.ics"],
    ["東京", "trip.ics"],
  ])("turns %j into %s", (title, filename) => {
    expect(icsFilename(title)).toBe(filename);
  });
});
