import { describe, expect, it } from "vitest";

import type { Booking } from "@/types";

import { bookingMoments, bookingStops, sortBookings } from "./bookings";
import { linkLabel, parseLink } from "./links";

const booking = (data: Partial<Booking> = {}): Booking => ({
  id: "b1",
  tripId: "t1",
  type: "STAY",
  title: "Casa Azul",
  confirmationCode: null,
  startDate: null,
  startTime: null,
  endDate: null,
  endTime: null,
  fromPlace: null,
  toPlace: null,
  locationName: null,
  link: null,
  notes: null,
  cost: null,
  expenseCents: null,
  isPrivate: false,
  createdBy: null,
  ...data,
});

describe("bookingMoments", () => {
  const summary = (data: Partial<Booking>) =>
    bookingMoments(booking(data)).map((m) => [m.date, m.time, m.label]);

  it("gives each dated end, named for the type", () => {
    expect(
      summary({ startDate: "2030-06-01", startTime: "15:00", endDate: "2030-06-03" }),
    ).toEqual([
      ["2030-06-01", "15:00", "Check in"],
      ["2030-06-03", null, "Check out"],
    ]);
    expect(summary({ type: "FLIGHT", endDate: "2030-06-03", endTime: "09:10" })).toEqual([
      ["2030-06-03", "09:10", "Arrives"],
    ]);
    expect(summary({})).toEqual([]);
  });

  it("skips an end that adds nothing to the same day", () => {
    const day = { startDate: "2030-06-01", endDate: "2030-06-01" };
    expect(summary(day)).toHaveLength(1);
    expect(summary({ ...day, endTime: "11:00" })).toHaveLength(2);
  });
});

describe("bookingStops", () => {
  const days = ["2030-06-01", "2030-06-02"];
  const flight = (data: Partial<Booking>) =>
    booking({
      type: "FLIGHT",
      fromPlace: "EWR",
      toPlace: "LIS",
      startDate: "2030-06-01",
      startTime: "23:15",
      endDate: "2030-06-01",
      endTime: "23:55",
      ...data,
    });
  const summary = (item: Booking) =>
    [...bookingStops([item], days)].map(([, stops]) =>
      stops.map((stop) => (stop.kind === "journey" ? `card ${stop.time}` : stop.moment.label)),
    );

  it("puts a flight with both places on one card", () => {
    expect(summary(flight({}))).toEqual([["card 23:15"], []]);
  });

  it("shows an overnight flight on the first of its days in the trip", () => {
    expect(summary(flight({ endDate: "2030-06-02", endTime: "11:20" }))).toEqual([
      ["card 23:15"],
      ["Arrives"],
    ]);
    expect(
      summary(flight({ startDate: "2030-05-31", endDate: "2030-06-01", endTime: "11:20" })),
    ).toEqual([["card 11:20"], []]);
  });

  it("lists both ends when a place is missing, and leaves out other days", () => {
    expect(summary(flight({ toPlace: null }))).toEqual([["Departs", "Arrives"], []]);
    expect(summary(flight({ startDate: "2031-01-01", endDate: null }))).toEqual([[], []]);
  });
});

it("sorts bookings by date and time, undated ones last", () => {
  const sorted = sortBookings([
    booking({ id: "undated" }),
    booking({ id: "day-only", startDate: "2030-06-01" }),
    booking({ id: "end-only", endDate: "2030-05-30" }),
    booking({ id: "morning", startDate: "2030-06-01", startTime: "08:00" }),
  ]);
  expect(sorted.map((b) => b.id)).toEqual(["end-only", "morning", "day-only", "undated"]);
});

it("reads links with or without a scheme", () => {
  expect(parseLink(" booking.com/x ")).toEqual({ link: "https://booking.com/x" });
  expect(parseLink("  ")).toEqual({ link: null });
  expect(parseLink("javascript:alert(1)")).toMatchObject({ error: expect.any(String) });
  expect(parseLink("https://exa mple")).toMatchObject({ error: expect.any(String) });
  expect(linkLabel("https://www.booking.com/x")).toBe("booking.com");
});
