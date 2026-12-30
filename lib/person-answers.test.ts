import { describe, expect, it } from "vitest";

import { ANSWER_LABELS, noAnswersText, readAnswers } from "@/lib/person-answers";
import type { MemberPreferences, TravelProfileSummary, TripPreferenceSummary } from "@/types";

const answeredAt = "2026-01-01T00:00:00.000Z";
const profile = (data: Partial<TravelProfileSummary> = {}): TravelProfileSummary => ({
  userId: "u",
  pace: null,
  budgetTier: null,
  dayRhythm: null,
  lodgingStyle: null,
  dietaryNotes: null,
  accessibilityNotes: null,
  interests: [],
  answeredAt,
  ...data,
});
const trip = (data: Partial<TripPreferenceSummary> = {}): TripPreferenceSummary => ({
  userId: "u",
  budgetComfort: null,
  interests: [],
  mustDo: null,
  dealBreakers: null,
  preferredRegion: null,
  preferredClimate: null,
  maxTravelHours: null,
  answeredAt,
  ...data,
});

describe("readAnswers", () => {
  it("marks a budget that differs from the usual one", () => {
    const usual = profile({ pace: "PACKED", budgetTier: "COMFORT" });
    const read = (data: Partial<TripPreferenceSummary>) =>
      readAnswers({ profile: usual, trip: trip(data) }, false)?.basics;
    expect(read({ budgetComfort: "MODERATE" })).toEqual([
      { label: "Pace", value: "Packed", onlyHere: false },
      { label: "Budget", value: "Mid-range", onlyHere: true },
    ]);
    expect(read({})?.[1]).toEqual({ label: "Budget", value: "Comfortable", onlyHere: false });
  });

  it("sorts interests into loves and skips", () => {
    const interests = [
      { tag: "HIKING", weight: -2 },
      { tag: "BEACH", weight: 1 },
      { tag: "FOOD", weight: 2 },
    ] as const;
    const answers = readAnswers({ profile: profile({ interests: [...interests] }), trip: null }, false);
    expect(answers).toMatchObject({ loves: ["Food & drink", "Beaches"], skips: ["Hiking"] });
  });

  it("shows where to go only until the trip has a destination", () => {
    const member = { profile: null, trip: trip({ preferredRegion: "ASIA", maxTravelHours: 8 }) };
    expect(readAnswers(member, true)?.forThisTrip.map(({ label }) => label)).toEqual([
      "Where to go",
      "Longest journey",
    ]);
    expect(readAnswers(member, false)).toBeNull();
  });

  it("only uses labels the table knows", () => {
    const answers = readAnswers(
      {
        profile: profile({
          pace: "PACKED",
          budgetTier: "COMFORT",
          dayRhythm: "FLEXIBLE",
          lodgingStyle: "HOTEL",
          dietaryNotes: "a",
          accessibilityNotes: "b",
        }),
        trip: trip({
          mustDo: "c",
          dealBreakers: "d",
          preferredRegion: "ASIA",
          preferredClimate: "WARM",
          maxTravelHours: 8,
        }),
      },
      true,
    )!;
    const used = [...answers.basics, ...answers.needs, ...answers.forThisTrip];
    expect(used.map(({ label }) => label)).toEqual(ANSWER_LABELS);
  });
});

it("tells someone who skipped every question from someone who hasn't been asked", () => {
  const member = (data: Partial<MemberPreferences>): MemberPreferences => ({
    userId: "u",
    name: "Maya",
    image: null,
    role: "VIEWER",
    profile: null,
    trip: null,
    ...data,
  });
  expect(noAnswersText(member({}), false)).toBe("Maya hasn't answered yet.");
  expect(noAnswersText(member({}), true)).toBe("You haven't answered yet.");
  expect(noAnswersText(member({ profile: profile() }), false)).toBe("Maya didn't add anything.");
});
