import {
  INTEREST_LABELS,
  INTEREST_TAGS,
  profileDefaultFor,
  type PreferenceQuestion,
} from "@/lib/preference-questions";
import { resolveEffectiveProfile, type PreferenceConflict } from "@/lib/preferences";
import type {
  ActivityType,
  InterestTag,
  MemberPreferences,
  PreferenceAnswers,
  TravelProfileSummary,
  TripPreferenceSummary,
} from "@/types";

/*
 * Pure helpers shared by the preference form (a client component) and the
 * profile read-back (a server component): what counts as an answer, how an
 * answer reads back, and how the form is seeded. Kept free of React so they're
 * unit-testable under vitest's lib/ include.
 */

type Answer = string | string[] | undefined;

/**
 * Whether a question counts as answered. Stricter than `id in answers`:
 * emptying a text box or clearing every tile leaves a value behind that saves
 * as nothing, and should read back as nothing.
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
 * Whether an answer differs from where it started. Every empty form ("", [],
 * absent) counts as the same blank, so clearing an unanswered question isn't a
 * change.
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
 * How an answer reads back on the form's rows and the profile card, or null
 * when there's nothing to show. Interests list every pick rather than
 * collapsing to "5 picked": knowing *which* five is the point of reading it
 * back.
 */
export function summarizeAnswer(
  question: PreferenceQuestion,
  answer: Answer,
): string | null {
  if (!hasAnswer(answer)) return null;

  if (Array.isArray(answer)) {
    if (isInterestQuestion(question)) {
      return answer
        .map((tag) => INTEREST_LABELS[tag as InterestTag] ?? tag)
        .join(", ");
    }
    return answer
      .map((value) => question.options?.find((o) => o.value === value)?.label ?? value)
      .join(", ");
  }

  if (question.kind === "text") return answer.trim();

  const option = question.options?.find((o) => o.value === answer);
  return option?.label ?? answer;
}

/** How a member feels about one interest. Every tag has exactly one feeling. */
export type InterestFeeling = "love" | "skip" | "none";

const NEXT_FEELING: Record<InterestFeeling, InterestFeeling> = {
  none: "love",
  love: "skip",
  skip: "none",
};

/**
 * The bank's "loves" and "would skip" questions. The page shows the two as one
 * set of tiles, since a tag can only be saved at one weight.
 */
export function interestPair(questions: readonly PreferenceQuestion[]): {
  love?: PreferenceQuestion;
  skip?: PreferenceQuestion;
} {
  const withSign = (sign: number) =>
    questions.find(
      ({ target }) =>
        (target.kind === "interests" || target.kind === "tripInterests") &&
        Math.sign(target.weight) === sign,
    );
  return { love: withSign(1), skip: withSign(-1) };
}

export function interestFeeling(
  love: PreferenceQuestion,
  skip: PreferenceQuestion,
  answers: PreferenceAnswers,
  tag: string,
): InterestFeeling {
  if (answers[love.id]?.includes(tag)) return "love";
  if (answers[skip.id]?.includes(tag)) return "skip";
  return "none";
}

/**
 * One tap on an interest tile: nothing, then love, then skip, then nothing.
 * Always writes both lists, so a tag never sits in the two at once.
 */
export function cycleInterest(
  love: PreferenceQuestion,
  skip: PreferenceQuestion,
  answers: PreferenceAnswers,
  tag: string,
): PreferenceAnswers {
  const next = NEXT_FEELING[interestFeeling(love, skip, answers, tag)];
  const without = (id: string) => {
    const picked = answers[id];
    return Array.isArray(picked) ? picked.filter((value) => value !== tag) : [];
  };
  return {
    ...answers,
    [love.id]: next === "love" ? [...without(love.id), tag] : without(love.id),
    [skip.id]: next === "skip" ? [...without(skip.id), tag] : without(skip.id),
  };
}

/**
 * Seeds the form so editing starts from the current state rather than a blank
 * run. In trip mode a question the member hasn't answered for this trip falls
 * back to their profile answer, which is what makes the overlapping questions
 * already answered instead of asked again.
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

/** "Maya", "You and Maya", "Maya, Theo and 2 others"; you always come first. */
function sideText(
  userIds: string[],
  names: Map<string, string>,
  youId: string | null,
): { text: string; plural: boolean } {
  const people = userIds
    .filter((id) => id !== youId)
    .map((id) => names.get(id) ?? "Someone")
    .sort((a, b) => a.localeCompare(b));
  if (youId && userIds.includes(youId)) people.unshift("You");
  const listed = people.length > 3 ? [...people.slice(0, 2), `${people.length - 2} others`] : people;
  return {
    text:
      listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}` : listed[0],
    // "You" takes the plural verb too.
    plural: people.length > 1 || people[0] === "You",
  };
}

export interface SkipNote {
  /** "Maya would skip historic sites", or "2 people would" */
  short: string;
  /** "Maya would skip this. Ken loves it." */
  full: string;
}

/** What to say beside a planned activity of each type that someone would skip. */
export type SkipNotes = Partial<Record<ActivityType, SkipNote>>;

/** Food is left out: everyone has to eat, so it would be under every meal. */
export function skipNotes(
  members: Pick<MemberPreferences, "userId" | "name" | "profile" | "trip">[],
  youId: string | null,
): SkipNotes {
  const names = new Map(members.map((m) => [m.userId, m.name ?? "Someone"]));
  const interests = members.map((m) => ({
    userId: m.userId,
    weights: resolveEffectiveProfile(m.profile, m.trip)?.interests ?? [],
  }));
  // A name for one person, a number for more, so a big group's note stays short.
  const say = (ids: string[]) =>
    ids.length > 1 ? { text: `${ids.length} people`, plural: true } : sideText(ids, names, youId);
  const notes: SkipNotes = {};
  for (const tag of INTEREST_TAGS) {
    if (tag === "FOOD") continue;
    const who = (sign: 1 | -1) =>
      interests
        .filter(({ weights }) => weights.some((w) => w.tag === tag && w.weight * sign > 0))
        .map(({ userId }) => userId);
    const [keen, against] = [who(1), who(-1)];
    if (against.length === 0) continue;
    const skippers = say(against).text;
    const fans = keen.length > 0 && say(keen);
    notes[tag] = {
      short: `${skippers} would skip ${INTEREST_LABELS[tag].toLowerCase()}`,
      full: [
        `${skippers} would skip this.`,
        fans && `${fans.text} ${fans.plural ? "love" : "loves"} it.`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  return notes;
}

/** Who wants what, as in "Maya loves it. You would skip it." */
export function describeConflict(
  conflict: PreferenceConflict,
  names: Map<string, string>,
  youId: string | null,
): string {
  const one = sideText(conflict.forUserIds, names, youId);
  const other = sideText(conflict.againstUserIds, names, youId);
  const say = (side: typeof one, singular: string, plural: string) =>
    `${side.text} ${side.plural ? plural : singular}.`;
  switch (conflict.kind) {
    case "interest":
      return `${say(one, "loves it", "love it")} ${say(other, "would skip it", "would skip it")}`;
    case "pace":
      return `${say(one, "likes packed days", "like packed days")} ${say(other, "likes a slow pace", "like a slow pace")}`;
    case "budget":
      return `${say(one, "is happy to spend more", "are happy to spend more")} ${say(other, "is on a tight budget", "are on a tight budget")}`;
    case "dayRhythm":
      return `${say(one, "stays out late", "stay out late")} ${say(other, "is up early", "are up early")}`;
    case "region":
    case "climate": {
      const everyone = sideText([...conflict.forUserIds, ...conflict.againstUserIds], names, youId);
      return `${everyone.text} ${conflict.summary}`;
    }
  }
}
