import { describe, expect, it } from "vitest";

import type { TripHeaderData, TripSections } from "@/types";

import { type BookingCost, itineraryTotals, sectionStatus, tripWhen } from "./trip-header";

describe("itineraryTotals", () => {
  it("counts days, planned days, activities, and planned cost", () => {
    expect(
      itineraryTotals([
        { activities: [{ cost: 12.5 }, { cost: null }] },
        { activities: [] },
        { activities: [{ cost: 30 }] },
      ]),
    ).toEqual({
      dayCount: 3,
      plannedDayCount: 2,
      activityCount: 3,
      plannedCost: 42.5,
    });
  });

  it("adds bookings, counting one that is also in Expenses once, at the larger amount", () => {
    const total = (...bookings: BookingCost[]) =>
      itineraryTotals([{ activities: [{ cost: 10 }] }], bookings).plannedCost;
    expect(total({ cost: 200, expenseCents: null })).toBe(210);
    expect(total({ cost: 200, expenseCents: 20_000 })).toBe(210);
    // A deposit, then a price that went up.
    expect(total({ cost: 200, expenseCents: 5_000 })).toBe(210);
    expect(total({ cost: 200, expenseCents: 21_050 })).toBe(220.5);
    expect(total({ cost: null, expenseCents: 5_000 }, { cost: null, expenseCents: null })).toBe(60);
  });

  it("sums decimal costs without floating-point drift", () => {
    const totals = itineraryTotals([
      { activities: [{ cost: 0.1 }, { cost: 0.2 }] },
    ]);
    expect(totals.plannedCost).toBe(0.3);
  });

  it("is all zeros for a trip without days", () => {
    expect(itineraryTotals([])).toEqual({
      dayCount: 0,
      plannedDayCount: 0,
      activityCount: 0,
      plannedCost: 0,
    });
  });
});

const header = (
  data: Partial<TripHeaderData> = {},
  sections: Partial<TripSections> = {},
): TripHeaderData => ({
  version: null,
  id: "t1",
  title: "Lisbon",
  destination: null,
  startDate: "2030-06-01T00:00:00.000Z",
  endDate: "2030-06-04T00:00:00.000Z",
  windowStart: null,
  windowEnd: null,
  durationDays: null,
  totalBudget: null,
  currency: "USD",
  role: "OWNER",
  archivedAt: null,
  memberCount: 4,
  ownerName: null,
  dayCount: 4,
  plannedDayCount: 0,
  activityCount: 0,
  plannedCost: 0,
  spentCents: 0,
  members: [],
  sections: {
    bookings: { flights: 0, stays: 0, other: 0 },
    pollsToVote: [],
    ideaCount: 0,
    balanceCents: 0,
    packing: { packed: 0, total: 0 },
    answeredCount: 0,
    ...sections,
  },
  ...data,
});

describe("sectionStatus", () => {
  it("says where each section stands", () => {
    expect(
      sectionStatus(
        header(
          { activityCount: 9 },
          {
            bookings: { flights: 2, stays: 1, other: 1 },
            pollsToVote: [{ question: "Which day?", closesAt: null }],
            balanceCents: -2400,
            packing: { packed: 9, total: 21 },
            answeredCount: 3,
          },
        ),
      ),
    ).toEqual({
      plan: "9 activities",
      bookings: "2 flights, 1 stay, 1 other",
      ideas: "1 poll to vote on",
      expenses: "You owe $24.00",
      packing: "9 of 21 packed",
      preferences: "3 of 4 answered",
    });
  });

  it("has words for empty sections and settled money", () => {
    expect(sectionStatus(header())).toMatchObject({ plan: "Nothing yet", expenses: "Nothing yet" });
    expect(sectionStatus(header({ startDate: null }))).toMatchObject({ plan: "Picking dates" });
    expect(sectionStatus(header({ spentCents: 500 }))).toMatchObject({
      expenses: "You're settled up",
    });
    expect(sectionStatus(header({ sections: null }))).toBeNull();
  });
});

describe("tripWhen", () => {
  const at = (iso: string) => tripWhen(header(), Date.parse(iso));

  it("counts down, then counts the days", () => {
    expect(at("2030-05-31T12:00:00Z")).toBe("Jun 1 – 4, 2030, in 1 day");
    expect(at("2030-06-02T12:00:00Z")).toBe("Jun 1 – 4, 2030, day 2 of 4");
    expect(at("2030-07-01T12:00:00Z")).toBe("Jun 1 – 4, 2030");
  });

  it("gives the window while dates are open", () => {
    const open = header({
      startDate: null,
      endDate: null,
      windowStart: "2030-06-01",
      windowEnd: "2030-06-30",
      durationDays: 5,
    });
    expect(tripWhen(open)).toBe("Sometime Jun 1 – 30, 2030, about 5 days");
    expect(tripWhen({ ...open, windowStart: null })).toBe("Dates not set");
  });
});
