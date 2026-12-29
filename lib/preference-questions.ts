import type {
  BudgetTier,
  DayRhythm,
  InterestTag,
  LodgingStyle,
  TravelPace,
  TravelProfileSummary,
  TravelRegion,
  Climate,
} from "@/types";

/**
 * The preference question banks, shipped as code rather than database rows so
 * every trip gets them without seeding — the same reasoning as the built-in
 * packing templates in lib/packing-templates.ts.
 *
 * This module imports types only, so the client deck can import it directly
 * instead of receiving ~20 question objects through the RSC payload. Both the
 * deck UI and saveMyPreferences call `deckFor`, so what gets rendered and what
 * gets validated cannot drift apart.
 *
 * Questions are declared as data so adding one is a one-line change, and so a
 * future image-swipe deck can render the same bank a different way.
 */

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

export type QuestionKind = "single-select" | "multi-select" | "text";

/** Columns on TravelProfile a question may write. */
export type ProfileField =
  | "pace"
  | "budgetTier"
  | "dayRhythm"
  | "lodgingStyle"
  | "dietaryNotes"
  | "accessibilityNotes";

/** Columns on TripPreference a question may write. */
export type TripPreferenceField =
  | "budgetComfort"
  | "mustDo"
  | "dealBreakers"
  | "preferredRegion"
  | "preferredClimate"
  | "maxTravelHours";

/** Trip fields whose option values are numeric strings, parsed on save. */
export const NUMERIC_TRIP_FIELDS: readonly TripPreferenceField[] = [
  "maxTravelHours",
];

/** Where an answer is written. */
export type AnswerTarget =
  | { kind: "profileField"; field: ProfileField }
  | { kind: "tripField"; field: TripPreferenceField }
  /**
   * Sets durable TravelInterest weights (the account-level deck).
   *
   * Picked tags are set to `weight`; unpicked tags already sitting at exactly
   * that weight are cleared. Clearing only at the answer's own weight is what
   * lets the +2 "love" and -2 "skip" questions both run over the same option
   * set without the second wiping out the first.
   */
  | { kind: "interests"; weight: number }
  /**
   * Sets TripInterest weights — the same semantics, scoped to one trip. These
   * are absolute overrides of the durable set, never deltas applied to it, so
   * answering here never rewrites the member's general taste.
   */
  | { kind: "tripInterests"; weight: number };

export interface QuestionOption {
  /** Stored value: an enum member, an InterestTag, or a numeric string. */
  value: string;
  label: string;
  emoji: string;
  description?: string;
}

export interface PreferenceQuestion {
  /** Stable: the answer-map key and the deck's React key. */
  id: string;
  prompt: string;
  /** One supporting line under the prompt. */
  hint?: string;
  kind: QuestionKind;
  target: AnswerTarget;
  /** Present for every kind except "text". */
  options?: readonly QuestionOption[];
  /** kind: "text" only. */
  placeholder?: string;
  maxLength?: number;
}

/* ------------------------------------------------------------------ */
/* Interest tag display data — the single source for labels and emoji  */
/* ------------------------------------------------------------------ */

export const INTEREST_TAGS: readonly InterestTag[] = [
  "FOOD",
  "NIGHTLIFE",
  "ART_MUSEUMS",
  "HISTORY",
  "NATURE",
  "HIKING",
  "BEACH",
  "WATER_SPORTS",
  "ADVENTURE",
  "SHOPPING",
  "WELLNESS",
  "LOCAL_LIFE",
];

export const INTEREST_LABELS: Record<InterestTag, string> = {
  FOOD: "Food & drink",
  NIGHTLIFE: "Nightlife",
  ART_MUSEUMS: "Art & museums",
  HISTORY: "Historic sites",
  NATURE: "Nature & parks",
  HIKING: "Hiking",
  BEACH: "Beaches",
  WATER_SPORTS: "Water sports",
  ADVENTURE: "Adventure sports",
  SHOPPING: "Shopping & markets",
  WELLNESS: "Spas & hot springs",
  LOCAL_LIFE: "Neighborhood walks",
};

export const INTEREST_EMOJI: Record<InterestTag, string> = {
  FOOD: "🍜",
  NIGHTLIFE: "🍸",
  ART_MUSEUMS: "🖼️",
  HISTORY: "🏛️",
  NATURE: "🌲",
  HIKING: "🥾",
  BEACH: "🏖️",
  WATER_SPORTS: "🏄",
  ADVENTURE: "🪂",
  SHOPPING: "🛍️",
  WELLNESS: "♨️",
  LOCAL_LIFE: "🚶",
};

/*
 * Short labels for the enum-valued profile fields, for anywhere an answer is
 * read back rather than asked: the member cards on the trip tab and the
 * profile summary on /trips. They live beside the question banks so a tile's
 * wording and the label it reads back as can't drift apart.
 */
export const PACE_LABELS: Record<TravelPace, string> = {
  RELAXED: "Relaxed pace",
  BALANCED: "Balanced pace",
  PACKED: "Packed days",
};

export const BUDGET_LABELS: Record<BudgetTier, string> = {
  SHOESTRING: "Shoestring budget",
  MODERATE: "Mid-range budget",
  COMFORT: "Comfortable budget",
  LUXURY: "Luxury budget",
};

export const RHYTHM_LABELS: Record<DayRhythm, string> = {
  EARLY_BIRD: "Early riser",
  FLEXIBLE: "Flexible hours",
  NIGHT_OWL: "Night owl",
};

export const LODGING_LABELS: Record<LodgingStyle, string> = {
  HOSTEL: "Hostels",
  RENTAL: "Apartments",
  HOTEL: "Hotels",
  BOUTIQUE: "Boutique hotels",
  CAMPING: "Camping",
};

/** Short names for "Asia vs Europe" lines, where the question's own wording won't fit. */
export const REGION_LABELS: Record<TravelRegion, string> = {
  ANYWHERE: "Anywhere",
  DOMESTIC: "Domestic",
  EUROPE: "Europe",
  ASIA: "Asia",
  AFRICA: "Africa",
  NORTH_AMERICA: "North America",
  SOUTH_AMERICA: "South America",
  OCEANIA: "Oceania",
};

export const CLIMATE_LABELS: Record<Climate, string> = {
  WARM: "Warm",
  MILD: "Mild",
  COLD: "Cold",
  NO_PREFERENCE: "Any weather",
};

/** Every interest tag as a tile, in INTEREST_TAGS order. */
const INTEREST_OPTIONS: readonly QuestionOption[] = INTEREST_TAGS.map(
  (tag) => ({
    value: tag,
    label: INTEREST_LABELS[tag],
    emoji: INTEREST_EMOJI[tag],
  }),
);

/** The four budget tiers, reused by the durable and per-trip budget questions. */
const BUDGET_OPTIONS: readonly QuestionOption[] = [
  {
    value: "SHOESTRING",
    label: "Shoestring",
    emoji: "🎒",
    description: "Hostels, street food, buses",
  },
  {
    value: "MODERATE",
    label: "Mid-range",
    emoji: "🧳",
    description: "Simple hotels, a nice dinner or two",
  },
  {
    value: "COMFORT",
    label: "Comfortable",
    emoji: "🚕",
    description: "Good hotels, taxis over buses",
  },
  {
    value: "LUXURY",
    label: "Luxury",
    emoji: "🥂",
    description: "Top hotels, tasting menus",
  },
];

/* ------------------------------------------------------------------ */
/* PROFILE_QUESTIONS — durable taste, asked on every deck run           */
/* ------------------------------------------------------------------ */

export const PROFILE_QUESTIONS: readonly PreferenceQuestion[] = [
  {
    id: "pace",
    prompt: "How full do you like your days?",
    kind: "single-select",
    target: { kind: "profileField", field: "pace" },
    options: [
      {
        value: "RELAXED",
        label: "Relaxed",
        emoji: "☕",
        description: "One or two plans a day, long lunches",
      },
      {
        value: "BALANCED",
        label: "Balanced",
        emoji: "🚶",
        description: "A plan for the morning, afternoons free",
      },
      {
        value: "PACKED",
        label: "Packed",
        emoji: "🏃",
        description: "Out early, back late, see it all",
      },
    ],
  },
  {
    id: "budget-tier",
    prompt: "What do you usually spend on a trip?",
    kind: "single-select",
    target: { kind: "profileField", field: "budgetTier" },
    options: BUDGET_OPTIONS,
  },
  {
    id: "day-rhythm",
    prompt: "Early starts or late nights?",
    kind: "single-select",
    target: { kind: "profileField", field: "dayRhythm" },
    options: [
      {
        value: "EARLY_BIRD",
        label: "Early riser",
        emoji: "🌅",
        description: "Up for sunrise, in bed by ten",
      },
      {
        value: "FLEXIBLE",
        label: "Flexible",
        emoji: "☀️",
        description: "Early or late, whatever the plan needs",
      },
      {
        value: "NIGHT_OWL",
        label: "Night owl",
        emoji: "🌙",
        description: "Slow mornings, dinner at nine, out late",
      },
    ],
  },
  {
    id: "lodging",
    prompt: "Where do you like to stay?",
    kind: "single-select",
    target: { kind: "profileField", field: "lodgingStyle" },
    options: [
      {
        value: "HOSTEL",
        label: "Hostel",
        emoji: "🛏️",
        description: "A dorm bed or a cheap private room",
      },
      {
        value: "RENTAL",
        label: "Apartment",
        emoji: "🏠",
        description: "Your own kitchen and front door",
      },
      {
        value: "HOTEL",
        label: "Hotel",
        emoji: "🏨",
        description: "Front desk, room cleaned daily",
      },
      {
        value: "BOUTIQUE",
        label: "Boutique hotel",
        emoji: "🛎️",
        description: "Small and independently run",
      },
      {
        value: "CAMPING",
        label: "Camping",
        emoji: "⛺",
        description: "Tent or campervan",
      },
    ],
  },
  {
    id: "interests-love",
    prompt: "What would you build a day around?",
    hint: "Pick as many as you like.",
    kind: "multi-select",
    target: { kind: "interests", weight: 2 },
    options: INTEREST_OPTIONS,
  },
  {
    id: "interests-skip",
    prompt: "What would you rather skip?",
    hint: "If anyone skips something, it stays off the group's plans.",
    kind: "multi-select",
    target: { kind: "interests", weight: -2 },
    options: INTEREST_OPTIONS,
  },
  {
    id: "dietary",
    prompt: "Any dietary needs?",
    hint: "Allergies, diets, foods you avoid. Everyone on your trips can see this.",
    kind: "text",
    target: { kind: "profileField", field: "dietaryNotes" },
    placeholder: "Vegetarian, no shellfish",
    maxLength: 200,
  },
  {
    id: "accessibility",
    prompt: "Anything that affects how you get around?",
    hint: "Stairs, long walks, motion sickness. Everyone on your trips can see this.",
    kind: "text",
    target: { kind: "profileField", field: "accessibilityNotes" },
    placeholder: "Bad knee, so no long staircases",
    maxLength: 200,
  },
];

/* ------------------------------------------------------------------ */
/* Shared trip questions — used by both trip banks                      */
/* ------------------------------------------------------------------ */

/*
 * Every trip question that also exists on the profile is an override: it opens
 * pre-filled with the member's usual answer, and leaving it alone means "same
 * as usual". Nothing here ever writes back to the durable profile.
 */

const TRIP_BUDGET_COMFORT: PreferenceQuestion = {
  id: "trip-budget-comfort",
  prompt: "What's your budget for this trip?",
  kind: "single-select",
  target: { kind: "tripField", field: "budgetComfort" },
  options: BUDGET_OPTIONS,
};

const TRIP_INTERESTS_UP: PreferenceQuestion = {
  id: "trip-interests-up",
  prompt: "What do you want to do on this trip?",
  hint: "Pick as many as you like.",
  kind: "multi-select",
  target: { kind: "tripInterests", weight: 2 },
  options: INTEREST_OPTIONS,
};

const TRIP_INTERESTS_DOWN: PreferenceQuestion = {
  id: "trip-interests-down",
  prompt: "Anything you'd skip on this trip?",
  hint: "If anyone skips something, it stays off the group's plans.",
  kind: "multi-select",
  target: { kind: "tripInterests", weight: -2 },
  options: INTEREST_OPTIONS,
};

/** These two are sent to the AI provider as typed, for members who agreed. */
const AI_TEXT_HINT =
  "Leave out names and health details. If you agree to AI suggestions, this is sent as you typed it.";

const TRIP_MUST_DO: PreferenceQuestion = {
  id: "trip-must-do",
  prompt: "Anything you don't want to miss?",
  hint: AI_TEXT_HINT,
  kind: "text",
  target: { kind: "tripField", field: "mustDo" },
  placeholder: "A cooking class",
  maxLength: 300,
};

const TRIP_DEAL_BREAKERS: PreferenceQuestion = {
  id: "trip-deal-breakers",
  prompt: "Any dealbreakers?",
  hint: AI_TEXT_HINT,
  kind: "text",
  target: { kind: "tripField", field: "dealBreakers" },
  placeholder: "Sharing a bed, flights before 8am",
  maxLength: 300,
};

/* ------------------------------------------------------------------ */
/* ITINERARY_QUESTIONS — asked once the destination is settled          */
/* ------------------------------------------------------------------ */

export const ITINERARY_QUESTIONS: readonly PreferenceQuestion[] = [
  TRIP_BUDGET_COMFORT,
  TRIP_INTERESTS_UP,
  TRIP_INTERESTS_DOWN,
  TRIP_MUST_DO,
  TRIP_DEAL_BREAKERS,
];

/* ------------------------------------------------------------------ */
/* DESTINATION_QUESTIONS — asked while the destination is undecided     */
/* ------------------------------------------------------------------ */

export const DESTINATION_QUESTIONS: readonly PreferenceQuestion[] = [
  {
    id: "dest-region",
    prompt: "Which part of the world?",
    kind: "single-select",
    target: { kind: "tripField", field: "preferredRegion" },
    options: [
      { value: "ANYWHERE", label: "Anywhere", emoji: "🗺️" },
      { value: "DOMESTIC", label: "Stay domestic", emoji: "🏠" },
      { value: "EUROPE", label: "Europe", emoji: "🌍" },
      { value: "ASIA", label: "Asia", emoji: "🌏" },
      { value: "AFRICA", label: "Africa", emoji: "🌍" },
      { value: "NORTH_AMERICA", label: "North America", emoji: "🌎" },
      { value: "SOUTH_AMERICA", label: "South America", emoji: "🌎" },
      { value: "OCEANIA", label: "Oceania", emoji: "🌏" },
    ],
  },
  {
    id: "dest-climate",
    prompt: "What weather do you want?",
    kind: "single-select",
    target: { kind: "tripField", field: "preferredClimate" },
    options: [
      {
        value: "WARM",
        label: "Warm",
        emoji: "☀️",
        description: "T-shirt weather",
      },
      {
        value: "MILD",
        label: "Mild",
        emoji: "⛅",
        description: "Light-jacket weather",
      },
      {
        value: "COLD",
        label: "Cold",
        emoji: "❄️",
        description: "Coats, maybe snow",
      },
      { value: "NO_PREFERENCE", label: "Any weather", emoji: "🌦️" },
    ],
  },
  {
    id: "dest-max-travel",
    prompt: "How long will you travel to get there?",
    hint: "The group goes with the shortest answer.",
    kind: "single-select",
    target: { kind: "tripField", field: "maxTravelHours" },
    options: [
      { value: "3", label: "Up to 3 hours", emoji: "🚗" },
      { value: "6", label: "Up to 6 hours", emoji: "🚆" },
      { value: "12", label: "Up to 12 hours", emoji: "✈️" },
      { value: "24", label: "Any distance", emoji: "🌐" },
    ],
  },
  TRIP_BUDGET_COMFORT,
  TRIP_INTERESTS_UP,
  TRIP_INTERESTS_DOWN,
  TRIP_MUST_DO,
  TRIP_DEAL_BREAKERS,
];

/* ------------------------------------------------------------------ */
/* Selectors                                                            */
/* ------------------------------------------------------------------ */

/**
 * The trip deck. An undecided destination means the group is still choosing
 * where to go, so it asks what would help them pick; otherwise it asks what
 * would shape the itinerary. The account-level deck is PROFILE_QUESTIONS, and
 * the two are asked at different times — signup versus joining a trip.
 */
export function tripDeckFor(
  destination: string | null,
): readonly PreferenceQuestion[] {
  return destination === null ? DESTINATION_QUESTIONS : ITINERARY_QUESTIONS;
}

/**
 * The member's usual answer to a trip question that overrides a profile field,
 * used to open the question pre-filled. Returns undefined for trip-only
 * questions (must-do, deal-breakers, region…) which have nothing to inherit.
 */
export function profileDefaultFor(
  question: PreferenceQuestion,
  profile: TravelProfileSummary | null,
): string | string[] | undefined {
  if (!profile) return undefined;

  if (question.target.kind === "tripField") {
    // Budget is the one scalar that exists in both layers.
    if (question.target.field === "budgetComfort") {
      return profile.budgetTier ?? undefined;
    }
    return undefined;
  }

  if (question.target.kind === "tripInterests") {
    const wanted = Math.sign(question.target.weight);
    const tags = profile.interests
      .filter((interest) => Math.sign(interest.weight) === wanted)
      .map((interest) => interest.tag);
    return tags.length > 0 ? tags : undefined;
  }

  return undefined;
}

/** Looks a question up across every bank. */
export function findQuestion(id: string): PreferenceQuestion | undefined {
  return ALL_QUESTIONS.get(id);
}

const ALL_QUESTIONS = new Map<string, PreferenceQuestion>(
  [
    ...PROFILE_QUESTIONS,
    ...ITINERARY_QUESTIONS,
    ...DESTINATION_QUESTIONS,
  ].map((question) => [question.id, question]),
);

/** Trip questions that inherit a default from the profile, for UI labelling. */
export function inheritsFromProfile(question: PreferenceQuestion): boolean {
  return (
    question.target.kind === "tripInterests" ||
    (question.target.kind === "tripField" &&
      question.target.field === "budgetComfort")
  );
}
