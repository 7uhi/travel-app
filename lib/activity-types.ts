import { INTEREST_LABELS, INTEREST_TAGS } from "@/lib/preference-questions";
import type { Activity, ActivityType, InterestTag } from "@/types";

/**
 * What kind of thing an activity is, in the words people use for what they
 * love and skip, so the plan can say when someone would skip something on it.
 * People can pick the type; until they do it is guessed, and a guess is only
 * ever shown, never saved, unless it came from a place someone picked.
 */

export const ACTIVITY_TYPES: readonly { value: ActivityType; label: string }[] = [
  ...INTEREST_TAGS.map((tag) => ({ value: tag, label: INTEREST_LABELS[tag] })),
  { value: "OTHER", label: "Something else" },
];

const words = (list: string) => new RegExp(`\\b(${list})\\b`);

/** What people go there to do. This says more than the place: lunch at a castle is lunch. */
const DOING: readonly [InterestTag, RegExp][] = [
  [
    "FOOD",
    words(
      "breakfast|brunch|lunch|dinner|supper|meal|food|eat|restaurants?|cafes?|coffee|ramen|sushi|tapas|bakery|izakaya|winery|wineries|vineyard|brewery|tasting|cooking class|street food|dessert|gelato",
    ),
  ],
  ["WELLNESS", words("spas?|onsen|hot springs?|saunas?|massage|yoga|hammam|bath ?house|thermal baths?")],
  ["HIKING", words("hikes?|hiking|treks?|trekking")],
  [
    "WATER_SPORTS",
    words(
      "snorkel(?:l?ing)?|scuba|diving|surf(?:ing)?|kayak(?:s|ing)?|canoe(?:s|ing)?|paddle ?board(?:ing)?|sailing|rafting|jet ?ski(?:s|ing)?|wakeboarding|windsurfing",
    ),
  ],
  [
    "ADVENTURE",
    words(
      "zip ?lin(?:e|ing)|bungee|bungy|sky ?diving|paragliding|ski(?:ing)?|snowboard(?:ing)?|rock climbing|canyoning|canyoneering|quad bikes?|atvs?|via ferrata",
    ),
  ],
  [
    "NIGHTLIFE",
    words("nightlife|night ?clubs?|clubbing|bar hopping|bar crawl|pub crawl|pubs?|cocktails?|karaoke|night out"),
  ],
  ["SHOPPING", words("shopping|shops?|markets?|malls?|souvenirs?|outlets?|bazaar|souk|thrifting")],
];

/** What the place is. */
const PLACE: readonly [InterestTag, RegExp][] = [
  ["ART_MUSEUMS", words("museums?|museu|musee|museo|galler(?:y|ies)|exhibits?|exhibitions?|street art|art")],
  [
    "HISTORY",
    words(
      "castles?|palaces?|temples?|shrines?|ruins?|cathedrals?|basilica|church(?:es)?|mosques?|synagogue|pagoda|monastery|monasteries|abbey|fort(?! (?:lauderdale|worth|myers|collins))|fortress|citadel|historic|historical|history|heritage|monuments?|memorials?|tombs?|mausoleum|archaeological|battlefield",
    ),
  ],
  ["BEACH", words("beach|beaches")],
  [
    "NATURE",
    words(
      "(?<!(?:theme|amusement|water|car|skate) )parks?(?! (?:the|at|near)\\b)|gardens?|forests?|woods|waterfalls?|lakes?|volcano|canyon|nature|wildlife|safari|botanical|bamboo grove|cherry blossoms?|glacier",
    ),
  ],
  [
    "LOCAL_LIFE",
    words("neighbou?rhoods?|walking tour|walk|stroll|wander(?:ing)?|explore the (?:city|town)"),
  ],
];

/** "Castle Street" and "Park Hotel" are named after a sight, not one themselves. */
const ONLY_NAMED_AFTER = words(
  "streets?|st|roads?|rd|avenues?|ave|hotels?|hostel|stations?|airport|terminal|check in|check out",
);

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ");

const firstMatch = (text: string, types: typeof DOING) =>
  types.find(([, pattern]) => pattern.test(text))?.[0] ?? null;

const placeIn = (text: string) => (ONLY_NAMED_AFTER.test(text) ? null : firstMatch(text, PLACE));

/** The best guess at an activity's type, or null. `place` is typeOfPlace's answer. */
export function guessActivityType(
  title: string,
  locationName: string | null = null,
  place: InterestTag | null = null,
): InterestTag | null {
  const name = plain(title);
  return (
    firstMatch(name, DOING) ??
    place ??
    placeIn(name) ??
    // After a comma comes the city, which can be a Bath or a Beach.
    placeIn(plain((locationName ?? "").split(",")[0]))
  );
}

/** The type to go by: the one picked, or a guess. */
export function activityType(
  activity: Pick<Activity, "type" | "title" | "locationName">,
): ActivityType | null {
  return activity.type ?? guessActivityType(activity.title, activity.locationName);
}

/** Geoapify categories, most specific first where one starts with another. */
const PLACE_CATEGORIES: readonly [string, InterestTag][] = [
  ["catering.bar", "NIGHTLIFE"],
  ["catering.pub", "NIGHTLIFE"],
  ["catering.taproom", "NIGHTLIFE"],
  ["catering", "FOOD"],
  ["adult.nightclub", "NIGHTLIFE"],
  ["adult.casino", "NIGHTLIFE"],
  ["entertainment.museum", "ART_MUSEUMS"],
  ["entertainment.culture.gallery", "ART_MUSEUMS"],
  ["entertainment.culture.arts_centre", "ART_MUSEUMS"],
  ["tourism.attraction.artwork", "ART_MUSEUMS"],
  ["tourism.attraction.viewpoint", "NATURE"],
  // The rest of tourism.sights, such as towers and bridges, can be brand new.
  ["tourism.sights.archaeological_site", "HISTORY"],
  ["tourism.sights.battlefield", "HISTORY"],
  ["tourism.sights.castle", "HISTORY"],
  ["tourism.sights.city_gate", "HISTORY"],
  ["tourism.sights.fort", "HISTORY"],
  ["tourism.sights.manor", "HISTORY"],
  ["tourism.sights.memorial", "HISTORY"],
  ["tourism.sights.monastery", "HISTORY"],
  ["tourism.sights.place_of_worship", "HISTORY"],
  ["tourism.sights.ruines", "HISTORY"],
  ["religion.place_of_worship", "HISTORY"],
  ["building.historic", "HISTORY"],
  ["building.place_of_worship", "HISTORY"],
  ["beach", "BEACH"],
  ["natural.water.hot_spring", "WELLNESS"],
  ["natural", "NATURE"],
  ["national_park", "NATURE"],
  ["leisure.park", "NATURE"],
  ["leisure.spa", "WELLNESS"],
  ["ski", "ADVENTURE"],
  ["entertainment.flying_fox", "ADVENTURE"],
  ["sport.dive_centre", "WATER_SPORTS"],
  ["commercial", "SHOPPING"],
];

/** What a Geoapify category such as "tourism.sights.castle" is to a traveler. */
export function typeOfPlace(category: string | undefined): InterestTag | null {
  const match = PLACE_CATEGORIES.find(
    ([prefix]) => category === prefix || category?.startsWith(`${prefix}.`),
  );
  return match?.[1] ?? null;
}
