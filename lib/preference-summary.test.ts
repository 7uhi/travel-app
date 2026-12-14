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
  counterpartQuestions,
  hasAnswer,
  isBlankProfile,
  prefillAnswers,
  shortLabelFor,
  stepAfterAnswer,
  summarizeAnswer,
  toggleMultiAnswer,
} from "@/lib/preference-summary";
import type { TravelProfileSummary, TripPreferenceSummary } from "@/types";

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

describe("counterpartQuestions", () => {
  it("pairs the loves and would-skip questions within a deck", () => {
    expect(
      counterpartQuestions(PROFILE_QUESTIONS, q("interests-love")).map(
        (x) => x.id,
      ),
    ).toEqual(["interests-skip"]);
    expect(
      counterpartQuestions(ITINERARY_QUESTIONS, q("trip-interests-down")).map(
        (x) => x.id,
      ),
    ).toEqual(["trip-interests-up"]);
  });

  it("has nothing to pair for non-interest questions", () => {
    expect(counterpartQuestions(PROFILE_QUESTIONS, q("pace"))).toEqual([]);
  });
});

describe("toggleMultiAnswer", () => {
  it("toggles a tile on and off", () => {
    const love = q("interests-love");
    const on = toggleMultiAnswer(PROFILE_QUESTIONS, {}, love, "FOOD");
    expect(on["interests-love"]).toEqual(["FOOD"]);
    const off = toggleMultiAnswer(PROFILE_QUESTIONS, on, love, "FOOD");
    expect(off["interests-love"]).toEqual([]);
  });

  it("moves a tag picked on the other side instead of saving a contradiction", () => {
    const answers = {
      "interests-love": ["FOOD", "HIKING"],
      "interests-skip": ["NIGHTLIFE"],
    };
    const next = toggleMultiAnswer(
      PROFILE_QUESTIONS,
      answers,
      q("interests-skip"),
      "FOOD",
    );
    expect(next["interests-love"]).toEqual(["HIKING"]);
    expect(next["interests-skip"]).toEqual(["NIGHTLIFE", "FOOD"]);

    // And the saved weights agree with what the review list showed.
    const parsed = parseAnswers(PROFILE_QUESTIONS, next);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.interests).toEqual([
      { tag: "FOOD", weight: -2 },
      { tag: "HIKING", weight: 2 },
      { tag: "NIGHTLIFE", weight: -2 },
    ]);
  });

  it("leaves an untouched counterpart absent rather than writing it empty", () => {
    const next = toggleMultiAnswer(
      PROFILE_QUESTIONS,
      {},
      q("interests-love"),
      "FOOD",
    );
    expect("interests-skip" in next).toBe(false);
  });

  it("does not mutate the answers it was given", () => {
    const answers = { "interests-love": ["FOOD"] };
    toggleMultiAnswer(PROFILE_QUESTIONS, answers, q("interests-skip"), "FOOD");
    expect(answers["interests-love"]).toEqual(["FOOD"]);
  });
});

describe("summarizeAnswer", () => {
  it("returns null for an unanswered question", () => {
    expect(summarizeAnswer(q("pace"), undefined)).toBeNull();
    expect(summarizeAnswer(q("dietary"), "  ")).toBeNull();
  });

  it("reads a single-select back as its option's emoji and label", () => {
    const pace = q("pace");
    const option = pace.options!.find((o) => o.value === "RELAXED")!;
    expect(summarizeAnswer(pace, "RELAXED")).toBe(
      `${option.emoji} ${option.label}`,
    );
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

describe("stepAfterAnswer", () => {
  it("moves to the next question on a normal run", () => {
    expect(stepAfterAnswer(2, 8, false)).toBe(3);
    expect(stepAfterAnswer(7, 8, false)).toBe(8);
  });

  it("returns to the review when editing a single answer", () => {
    expect(stepAfterAnswer(2, 8, true)).toBe(8);
  });
});
