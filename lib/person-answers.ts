import {
  CLIMATE_LABELS,
  INTEREST_LABELS,
  PROFILE_QUESTIONS,
  REGION_LABELS,
} from "@/lib/preference-questions";
import type { PreferenceQuestion } from "@/lib/preference-questions";
import { prefillAnswers, shortLabelFor, summarizeAnswer } from "@/lib/preference-summary";
import { resolveEffectiveProfile } from "@/lib/preferences";
import type { MemberPreferences } from "@/types";

export interface AnswerNote {
  label: string;
  text: string;
}

export interface PersonAnswers {
  /** Pace, budget and the like. onlyHere marks one that differs from their usual. */
  basics: { label: string; value: string; onlyHere: boolean }[];
  /** Interest names, strongest first. */
  loves: string[];
  skips: string[];
  /** From the travel profile; everyone on the trip sees them. */
  needs: AnswerNote[];
  forThisTrip: AnswerNote[];
}

const BASICS = PROFILE_QUESTIONS.filter(({ kind }) => kind === "single-select");

/** The usual label speaks to the person themselves. */
const basicLabel = (question: PreferenceQuestion) =>
  question.target.kind === "profileField" && question.target.field === "lodgingStyle"
    ? "Stays"
    : shortLabelFor(question);

/** Every label below, in the order they're shown. */
export const ANSWER_LABELS = [
  ...BASICS.map(basicLabel),
  "Food",
  "Getting around",
  "Doesn't want to miss",
  "Dealbreakers",
  "Where to go",
  "Weather",
  "Longest journey",
];

/**
 * One member's answers as they apply on this trip, ready to read back. Null
 * when there's nothing to show.
 */
export function readAnswers(
  { profile: usual, trip }: Pick<MemberPreferences, "profile" | "trip">,
  destinationUndecided: boolean,
): PersonAnswers | null {
  const profile = resolveEffectiveProfile(usual, trip);
  if (!profile) return null;

  const saved = prefillAnswers("profile", PROFILE_QUESTIONS, profile, null);
  const basics = BASICS.flatMap((question) => {
    const value = summarizeAnswer(question, saved[question.id]);
    if (!value) return [];
    const { target } = question;
    return {
      label: basicLabel(question),
      value,
      // Only means something against a usual to differ from.
      onlyHere:
        target.kind === "profileField" &&
        target.field === "budgetTier" &&
        Boolean(usual?.budgetTier && trip?.budgetComfort) &&
        usual?.budgetTier !== trip?.budgetComfort,
    };
  });
  const byWeight = [...profile.interests].sort((a, b) => b.weight - a.weight);

  const answers: PersonAnswers = {
    basics,
    loves: byWeight.filter(({ weight }) => weight > 0).map(({ tag }) => INTEREST_LABELS[tag]),
    skips: byWeight.filter(({ weight }) => weight < 0).map(({ tag }) => INTEREST_LABELS[tag]),
    needs: written([
      ["Food", profile.dietaryNotes],
      ["Getting around", profile.accessibilityNotes],
    ]),
    forThisTrip: written([
      ["Doesn't want to miss", trip?.mustDo],
      ["Dealbreakers", trip?.dealBreakers],
      // Only asked, and only useful, until the trip has a destination.
      ...(destinationUndecided && trip
        ? ([
            ["Where to go", trip.preferredRegion && REGION_LABELS[trip.preferredRegion]],
            ["Weather", trip.preferredClimate && CLIMATE_LABELS[trip.preferredClimate]],
            [
              "Longest journey",
              trip.maxTravelHours === null ? null : `${trip.maxTravelHours} hours`,
            ],
          ] as [string, string | null][])
        : []),
    ]),
  };
  return Object.values(answers).some((list) => list.length > 0) ? answers : null;
}

function written(notes: [label: string, text: string | null | undefined][]): AnswerNote[] {
  return notes.flatMap(([label, text]) => (text ? { label, text } : []));
}

/** Said in place of the answers of someone who gave none. */
export function noAnswersText(member: MemberPreferences, isYou: boolean): string {
  const name = isYou ? "You" : (member.name ?? "This person");
  // A saved but empty profile still counts as answered elsewhere.
  return member.profile || member.trip
    ? `${name} didn't add anything.`
    : `${name} ${isYou ? "haven't" : "hasn't"} answered yet.`;
}
