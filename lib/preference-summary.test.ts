import { describe, expect, it } from "vitest";

import { parseAnswers } from "@/lib/preference-answers";
import {
  ITINERARY_QUESTIONS,
  PROFILE_QUESTIONS,
  findQuestion,
  type PreferenceQuestion,
} from "@/lib/preference-questions";
import {
  answerChanged,
  cycleInterest,
  describeConflict,
  hasAnswer,
  interestFeeling,
  interestPair,
  isBlankProfile,
  prefillAnswers,
  shortLabelFor,
  skipNotes,
  summarizeAnswer,
} from "@/lib/preference-summary";
import type { PreferenceConflict } from "@/lib/preferences";
import type {
  PreferenceAnswers,
  TravelProfileSummary,
  TripPreferenceSummary,
} from "@/types";

/** Looks a question up by id, failing loudly if the bank no longer has it. */
function q(id: string): PreferenceQuestion {
  const question = findQuestion(id);
  if (!question) throw new Error(`No question "${id}"`);
  return question;
}

const BLANK_PROFILE: TravelProfileSummary = {
  userId: "u1",
  pace: null,
  budgetTier: null,
  dayRhythm: null,
  lodgingStyle: null,
  dietaryNotes: null,
  accessibilityNotes: null,
  interests: [],
  answeredAt: "2026-01-01T00:00:00.000Z",
};

const PROFILE: TravelProfileSummary = {
  ...BLANK_PROFILE,
  pace: "RELAXED",
  budgetTier: "MODERATE",
  dietaryNotes: "No shellfish",
  interests: [
    { tag: "FOOD", weight: 2 },
    { tag: "HIKING", weight: 2 },
    { tag: "NIGHTLIFE", weight: -2 },
  ],
};

describe("hasAnswer", () => {
  it("treats every empty form as unanswered", () => {
    expect(hasAnswer(undefined)).toBe(false);
    expect(hasAnswer("")).toBe(false);
    expect(hasAnswer("   ")).toBe(false);
    expect(hasAnswer([])).toBe(false);
    expect(hasAnswer("RELAXED")).toBe(true);
    expect(hasAnswer(["FOOD"])).toBe(true);
  });
});

describe("answerChanged", () => {
  it("ignores blank-to-blank, including skipping an unanswered question", () => {
    expect(answerChanged(undefined, "")).toBe(false);
    expect(answerChanged(undefined, [])).toBe(false);
  });

  it("flags adding, clearing and changing an answer", () => {
    expect(answerChanged(undefined, "RELAXED")).toBe(true);
    expect(answerChanged("RELAXED", "")).toBe(true);
    expect(answerChanged("RELAXED", "PACKED")).toBe(true);
  });

  it("compares picks as a set, so reordering isn't a change", () => {
    expect(answerChanged(["FOOD", "HIKING"], ["HIKING", "FOOD"])).toBe(false);
    expect(answerChanged(["FOOD"], ["FOOD", "HIKING"])).toBe(true);
  });
});

describe("interestPair", () => {
  it("finds the loves and would-skip questions of each bank", () => {
    const ids = (bank: readonly PreferenceQuestion[]) => {
      const { love, skip } = interestPair(bank);
      return [love?.id, skip?.id];
    };
    expect(ids(PROFILE_QUESTIONS)).toEqual(["interests-love", "interests-skip"]);
    expect(ids(ITINERARY_QUESTIONS)).toEqual([
      "trip-interests-up",
      "trip-interests-down",
    ]);
  });
});

describe("cycleInterest", () => {
  const love = q("interests-love");
  const skip = q("interests-skip");

  it("goes from nothing to love, to skip, and back to nothing", () => {
    let answers: PreferenceAnswers = {};
    const feelings = [];
    for (let tap = 0; tap < 3; tap++) {
      answers = cycleInterest(love, skip, answers, "FOOD");
      feelings.push(interestFeeling(love, skip, answers, "FOOD"));
    }
    expect(feelings).toEqual(["love", "skip", "none"]);
  });

  it("moves only the tapped interest, and saves without a contradiction", () => {
    const answers = {
      "interests-love": ["FOOD", "HIKING"],
      "interests-skip": ["NIGHTLIFE"],
    };
    const next = cycleInterest(love, skip, answers, "FOOD");
    expect(next["interests-love"]).toEqual(["HIKING"]);
    expect(next["interests-skip"]).toEqual(["NIGHTLIFE", "FOOD"]);
    expect(answers["interests-love"]).toEqual(["FOOD", "HIKING"]);

    const parsed = parseAnswers(PROFILE_QUESTIONS, next);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.interests).toEqual([
      { tag: "FOOD", weight: -2 },
      { tag: "HIKING", weight: 2 },
      { tag: "NIGHTLIFE", weight: -2 },
    ]);
  });
});

describe("summarizeAnswer", () => {
  it("returns null for an unanswered question", () => {
    expect(summarizeAnswer(q("pace"), undefined)).toBeNull();
    expect(summarizeAnswer(q("dietary"), "  ")).toBeNull();
  });

  it("reads a single-select back as its option's label", () => {
    expect(summarizeAnswer(q("pace"), "RELAXED")).toBe("Relaxed");
  });

  it("names every interest picked rather than a count", () => {
    const summary = summarizeAnswer(q("interests-love"), [
      "FOOD",
      "HIKING",
      "BEACH",
    ]);
    expect(summary).toContain("Food & drink");
    expect(summary).toContain("Hiking");
    expect(summary).toContain("Beaches");
    expect(summary).not.toMatch(/picked/);
  });

  it("keeps a text answer whole, trimmed", () => {
    const long = "Severe tree-nut allergy, carry an EpiPen at all times";
    expect(summarizeAnswer(q("dietary"), `  ${long} `)).toBe(long);
  });
});

describe("shortLabelFor", () => {
  it("labels by what the answer sets, not by the prompt", () => {
    expect(shortLabelFor(q("interests-love"))).toBe("Loves");
    expect(shortLabelFor(q("interests-skip"))).toBe("Would skip");
    expect(shortLabelFor(q("dietary"))).toBe("Dietary needs");
    expect(shortLabelFor(q("trip-budget-comfort"))).toBe("Budget");
  });

  it("has a label for every question in every bank", () => {
    for (const question of [...PROFILE_QUESTIONS, ...ITINERARY_QUESTIONS]) {
      expect(shortLabelFor(question)).toBeTruthy();
    }
  });
});

describe("prefillAnswers", () => {
  it("reads a profile back into the profile deck's answers", () => {
    const answers = prefillAnswers("profile", PROFILE_QUESTIONS, PROFILE, null);
    expect(answers).toMatchObject({
      pace: "RELAXED",
      "budget-tier": "MODERATE",
      dietary: "No shellfish",
      "interests-love": ["FOOD", "HIKING"],
      "interests-skip": ["NIGHTLIFE"],
    });
    expect("day-rhythm" in answers).toBe(false);
  });

  it("prefers this trip's answer and falls back to the usual one", () => {
    const trip: TripPreferenceSummary = {
      userId: "u1",
      budgetComfort: "LUXURY",
      interests: [],
      mustDo: null,
      dealBreakers: null,
      preferredRegion: null,
      preferredClimate: null,
      maxTravelHours: null,
      answeredAt: "2026-01-01T00:00:00.000Z",
    };
    const answers = prefillAnswers("trip", ITINERARY_QUESTIONS, PROFILE, trip);
    expect(answers["trip-budget-comfort"]).toBe("LUXURY");
    // No trip interests yet: inherited from the profile.
    expect(answers["trip-interests-up"]).toEqual(["FOOD", "HIKING"]);
  });
});

describe("isBlankProfile", () => {
  it("is true only when nothing at all was answered", () => {
    expect(isBlankProfile(BLANK_PROFILE)).toBe(true);
    expect(isBlankProfile({ ...BLANK_PROFILE, dietaryNotes: "Vegan" })).toBe(
      false,
    );
    expect(
      isBlankProfile({
        ...BLANK_PROFILE,
        interests: [{ tag: "FOOD", weight: 2 }],
      }),
    ).toBe(false);
  });
});

describe("describeConflict", () => {
  const names = new Map(["Ana", "Ben", "Cam", "Dee", "Eve"].map((name) => [name[0], name]));
  const say = (data: Partial<PreferenceConflict>, youId: string | null = null) =>
    describeConflict(
      {
        kind: "interest",
        tag: "HIKING",
        summary: "",
        forUserIds: ["A"],
        againstUserIds: ["B"],
        severity: 1,
        ...data,
      },
      names,
      youId,
    );

  it("names both sides, with you first", () => {
    expect(say({})).toBe("Ana loves it. Ben would skip it.");
    expect(say({ kind: "pace" }, "B")).toBe("Ana likes packed days. You like a slow pace.");
    expect(say({ kind: "budget", forUserIds: ["A", "C"] }, "C")).toBe(
      "You and Ana are happy to spend more. Ben is on a tight budget.",
    );
    expect(say({ kind: "dayRhythm", forUserIds: ["A", "B", "C", "D"], againstUserIds: ["E"] })).toBe(
      "Ana, Ben and 2 others stay out late. Eve is up early.",
    );
  });

  it("keeps the answers for places and weather", () => {
    expect(say({ kind: "region", summary: "want different regions: Asia vs Europe" })).toBe(
      "Ana and Ben want different regions: Asia vs Europe",
    );
  });
});

describe("skipNotes", () => {
  const member = (
    userId: string,
    name: string | null,
    interests: TravelProfileSummary["interests"],
    trip: TripPreferenceSummary | null = null,
  ) => ({ userId, name, profile: { ...BLANK_PROFILE, userId, interests }, trip });

  it("names who would skip a thing, and who loves it", () => {
    const members = [
      member("u1", "Maya", [{ tag: "HISTORY", weight: -2 }]),
      member("u2", "Ken", [{ tag: "HISTORY", weight: 2 }]),
    ];
    expect(skipNotes(members, null)).toEqual({
      HISTORY: {
        short: "Maya would skip historic sites",
        full: "Maya would skip this. Ken loves it.",
      },
    });
    expect(skipNotes(members, "u1").HISTORY?.full).toBe("You would skip this. Ken loves it.");
  });

  it("counts people once there is more than one, you included", () => {
    const skips = { tag: "HISTORY", weight: -2 } as const;
    const loves = { tag: "HISTORY", weight: 2 } as const;
    const members = [
      member("u1", "Maya", [skips]),
      member("u2", "Ken", [skips]),
      member("u3", "Ana", [loves]),
      member("u4", "Leo", [loves]),
      member("u5", "Noa", [loves]),
    ];
    expect(skipNotes(members, "u1").HISTORY).toEqual({
      short: "2 people would skip historic sites",
      full: "2 people would skip this. 3 people love it.",
    });
  });

  it("says nothing of love when there is none", () => {
    const members = [member("u1", null, [{ tag: "BEACH", weight: -2 }]), member("u2", "Ken", [])];
    expect(skipNotes(members, "u2").BEACH?.full).toBe("Someone would skip this.");
  });

  it("leaves out food, things nobody skips, and people who haven't answered", () => {
    expect(
      skipNotes(
        [
          member("u1", "Maya", [
            { tag: "FOOD", weight: -2 },
            { tag: "HIKING", weight: 2 },
          ]),
          { userId: "u2", name: "Ken", profile: null, trip: null },
        ],
        null,
      ),
    ).toEqual({});
  });
});
