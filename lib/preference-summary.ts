import {
  INTEREST_EMOJI,
  INTEREST_LABELS,
  profileDefaultFor,
  type PreferenceQuestion,
} from "@/lib/preference-questions";
import type {
  InterestTag,
  PreferenceAnswers,
  TravelProfileSummary,
  TripPreferenceSummary,
} from "@/types";

/*
 * Pure helpers shared by the preference deck (a client component) and the
 * profile read-back (a server component): what counts as an answer, how an
 * answer reads back, and how the deck is seeded. Kept free of React so they're
 * unit-testable under vitest's lib/ include.
 */

type Answer = string | string[] | undefined;

/**
 * Whether a step counts as answered. Stricter than `id in answers`: emptying a
 * text box or deselecting every tile leaves a value behind that saves as
 * nothing, and a dot or row that claims otherwise sends someone hunting for a
 * gap that isn't there.
 */
export function hasAnswer(value: Answer): value is string | string[] {
  if (value === undefined) return false;
  return Array.isArray(value) ? value.length > 0 : value.trim() !== "";
}

/** Whether an answer still equals the default it was seeded from. */
export function sameAnswer(answer: Answer, fallback: Answer): boolean {
  if (answer === undefined || fallback === undefined) return false;
  if (Array.isArray(answer) && Array.isArray(fallback)) {
    return (
      answer.length === fallback.length &&
      [...answer].sort().join() === [...fallback].sort().join()
    );
  }
  return answer === fallback;
}

/**
 * Whether an answer differs from where it started, for the review list's
 * "Changed" marker. Every empty form ("", [], absent) counts as the same
 * blank, so skipping an unanswered question isn't flagged as a change.
 */
export function answerChanged(before: Answer, after: Answer): boolean {
  const had = hasAnswer(before);
  const has = hasAnswer(after);
  if (!had && !has) return false;
  if (had !== has) return true;
  return !sameAnswer(before, after);
}

/**
 * A short name for what a question sets, for read-back rows ("Loves",
 * "Dietary needs"). Keyed by where the answer is written rather than by id or
 * prompt, so rewording a question never changes its read-back label.
 */
export function shortLabelFor(question: PreferenceQuestion): string {
  const { target } = question;
  switch (target.kind) {
    case "interests":
    case "tripInterests":
      return target.weight > 0 ? "Loves" : "Would skip";
    case "profileField":
      return PROFILE_FIELD_LABELS[target.field];
    case "tripField":
      return TRIP_FIELD_LABELS[target.field];
  }
}

const PROFILE_FIELD_LABELS = {
  pace: "Pace",
  budgetTier: "Budget",
  dayRhythm: "Daily rhythm",
  lodgingStyle: "Where you stay",
  dietaryNotes: "Dietary needs",
  accessibilityNotes: "Getting around",
} as const;

const TRIP_FIELD_LABELS = {
  budgetComfort: "Budget",
  mustDo: "Don't want to miss",
  dealBreakers: "Dealbreakers",
  preferredRegion: "Region",
  preferredClimate: "Weather",
  maxTravelHours: "Travel time",
} as const;

function isInterestQuestion(question: PreferenceQuestion): boolean {
  return (
    question.target.kind === "interests" ||
    question.target.kind === "tripInterests"
  );
}

/**
 * How an answer reads back in the review list and on the profile card, or
 * null when there's nothing to show. Interests list every pick (with emoji)
 * rather than collapsing to "5 picked" — knowing *which* five is the point of
 * reading it back; the UI clamps long lines instead.
 */
export function summarizeAnswer(
  question: PreferenceQuestion,
  answer: Answer,
): string | null {
  if (!hasAnswer(answer)) return null;

  if (Array.isArray(answer)) {
    if (isInterestQuestion(question)) {
      return answer
        .map((tag) => {
          const t = tag as InterestTag;
          return `${INTEREST_EMOJI[t] ?? ""} ${INTEREST_LABELS[t] ?? tag}`.trim();
        })
        .join(", ");
    }
    return answer
      .map((value) => question.options?.find((o) => o.value === value)?.label ?? value)
      .join(", ");
  }

  if (question.kind === "text") return answer.trim();

  const option = question.options?.find((o) => o.value === answer);
  return option ? `${option.emoji} ${option.label}` : answer;
}

/**
 * The questions in the same deck that write the same interest set with the
 * opposite sign — "loves" and "would skip". A tag can only sit at one weight,
 * so picking it on one side has to take it off the other.
 */
export function counterpartQuestions(
  questions: readonly PreferenceQuestion[],
  question: PreferenceQuestion,
): PreferenceQuestion[] {
  const { target } = question;
  if (target.kind !== "interests" && target.kind !== "tripInterests") return [];
  return questions.filter(
    (other) =>
      other.id !== question.id &&
      other.target.kind === target.kind &&
      Math.sign(other.target.weight) === -Math.sign(target.weight),
  );
}

/**
 * Toggles one tile of a multi-select question. Turning on an interest also
 * removes it from the opposite-sign question: before, picking "Nightlife" as
 * both a love and a skip was accepted and the later question silently won on
 * save, so the review list showed one thing and the profile stored another.
 *
 * Only removes from a counterpart that already has an answer, so an untouched
 * question stays untouched (absent ≠ explicitly empty — see parseAnswers).
 */
export function toggleMultiAnswer(
  questions: readonly PreferenceQuestion[],
  answers: PreferenceAnswers,
  question: PreferenceQuestion,
  value: string,
): PreferenceAnswers {
  const current = answers[question.id];
  const picked = Array.isArray(current) ? current : [];
  const turningOn = !picked.includes(value);
  const next: PreferenceAnswers = {
    ...answers,
    [question.id]: turningOn
      ? [...picked, value]
      : picked.filter((v) => v !== value),
  };

  if (turningOn) {
    for (const other of counterpartQuestions(questions, question)) {
      const theirs = next[other.id];
      if (Array.isArray(theirs) && theirs.includes(value)) {
        next[other.id] = theirs.filter((v) => v !== value);
      }
    }
  }
  return next;
}

/**
 * Seeds the deck so editing starts from the current state rather than a blank
 * run. In trip mode a question the member hasn't answered for this trip falls
 * back to their profile answer, which is what makes the overlapping questions
 * one-tap confirmations instead of a re-interrogation.
 */
export function prefillAnswers(
  mode: "profile" | "trip",
  questions: readonly PreferenceQuestion[],
  profile: TravelProfileSummary | null,
  tripPreference: TripPreferenceSummary | null,
): PreferenceAnswers {
  const answers: PreferenceAnswers = {};

  for (const question of questions) {
    const { target } = question;

    if (mode === "profile") {
      if (target.kind === "profileField") {
        const value = profile?.[target.field];
        if (value != null && value !== "") answers[question.id] = value;
      } else if (target.kind === "interests" && profile) {
        // Match on sign, not the exact weight, so a value that has drifted
        // still reads back as the answer it came from.
        const wanted = Math.sign(target.weight);
        const tags = profile.interests
          .filter((interest) => Math.sign(interest.weight) === wanted)
          .map((interest) => interest.tag);
        if (tags.length > 0) answers[question.id] = tags;
      }
      continue;
    }

    if (target.kind === "tripField") {
      const stored = tripPreference?.[target.field];
      if (stored != null && stored !== "") {
        answers[question.id] = String(stored);
        continue;
      }
    } else if (target.kind === "tripInterests" && tripPreference) {
      const wanted = Math.sign(target.weight);
      const tags = tripPreference.interests
        .filter((interest) => Math.sign(interest.weight) === wanted)
        .map((interest) => interest.tag);
      if (tags.length > 0) {
        answers[question.id] = tags;
        continue;
      }
    }

    // No trip-specific answer yet: inherit the member's usual one.
    const inherited = profileDefaultFor(question, profile);
    if (inherited !== undefined) answers[question.id] = inherited;
  }

  return answers;
}

/**
 * Whether a saved profile holds no answers at all — the row exists (every
 * question was skipped, or it was created empty) but there's nothing to read
 * back. Shown as the set-up state rather than an empty card.
 */
export function isBlankProfile(profile: TravelProfileSummary): boolean {
  return (
    profile.pace === null &&
    profile.budgetTier === null &&
    profile.dayRhythm === null &&
    profile.lodgingStyle === null &&
    !profile.dietaryNotes &&
    !profile.accessibilityNotes &&
    profile.interests.length === 0
  );
}

/**
 * The step to show after the member answers the question at `step`. A normal
 * run moves on to the next question; an edit opened from the review list (or
 * deep-linked from the profile card) goes straight back to the review, so
 * changing one answer is: tap the row, tap the new answer, save.
 */
export function stepAfterAnswer(
  step: number,
  questionCount: number,
  editingOne: boolean,
): number {
  if (editingOne) return questionCount;
  return Math.min(step + 1, questionCount);
}
