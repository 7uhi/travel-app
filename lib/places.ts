import { typeOfPlace } from "@/lib/activity-types";
import type { PlaceSuggestion } from "@/types";

/**
 * Place suggestions for the location and destination fields, and spots for the
 * trip map, from Geoapify. Only the server talks to it, so the key stays
 * private and Geoapify never sees who is asking.
 * Off without GEOAPIFY_API_KEY: the fields are then plain text boxes, and
 * trips have no map.
 *
 * The free plan allows 3,000 lookups a day and asks for the credit links shown
 * under the suggestions (components/ui/PlaceField.tsx) and on the map.
 * GEOAPIFY_BASE_URL points the browser tests at a stand-in.
 */

const API = `${process.env.GEOAPIFY_BASE_URL ?? "https://api.geoapify.com"}/v1/geocode`;
const TIMEOUT_MS = 4_000;
/** Few enough to take in at a glance, and to fit beside the box on a phone. */
const LIMIT = 4;
/** A destination doesn't move; looking it up once a month is plenty. */
const DESTINATION_CACHE_SECONDS = 30 * 24 * 60 * 60;

/** Shorter text matches too much to be useful. */
export const MIN_PLACE_QUERY = 3;
/** The longest location an idea can store; activities allow more. */
export const MAX_PLACE_LENGTH = 80;

export function arePlaceSuggestionsEnabled(): boolean {
  return Boolean(process.env.GEOAPIFY_API_KEY?.trim());
}

/** Plenty for planning a whole trip in a day, and a tenth of the free plan. */
export const USER_DAILY_LOOKUPS = 300;
let lookups = { day: "", byUser: new Map<string, number>() };

/**
 * Counts lookups for this person; false once they've had today's share.
 * Kept in memory, so each server instance counts on its own. That stops one
 * account from casually using up everyone's lookups without a database write
 * per keystroke, and the worst case is only that suggestions pause for a day.
 */
export function takeLookup(
  userId: string,
  count = 1,
  now = new Date(),
): boolean {
  const day = now.toISOString().slice(0, 10);
  if (lookups.day !== day) lookups = { day, byUser: new Map() };
  const used = lookups.byUser.get(userId) ?? 0;
  if (used >= USER_DAILY_LOOKUPS) return false;
  lookups.byUser.set(userId, used + count);
  return true;
}

/** The fields we read from a Geoapify result; any of them can be missing. */
interface GeoapifyResult {
  name?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  country_code?: string;
  result_type?: string;
  /** Such as "tourism.sights.castle" or "accommodation.hotel". */
  category?: string;
  address_line1?: string;
  address_line2?: string;
  lat?: number;
  lon?: number;
  rank?: { confidence?: number; match_type?: string };
}

async function lookUp(
  endpoint: "autocomplete" | "search",
  params: Record<string, string>,
  init?: RequestInit,
): Promise<GeoapifyResult[]> {
  const query = new URLSearchParams({
    ...params,
    format: "json",
    lang: "en",
    apiKey: process.env.GEOAPIFY_API_KEY?.trim() ?? "",
  });
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(`${API}/${endpoint}?${query}`, {
    ...init,
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
  // The status only: the URL holds the key and what someone typed.
  if (!response.ok) throw new Error(`Geoapify answered ${response.status}`);
  const body: { results?: GeoapifyResult[] } = await response.json();
  return body.results ?? [];
}

type Position = [longitude: number, latitude: number];

const positionOf = ({ lat, lon }: GeoapifyResult): Position | null =>
  lat === undefined || lon === undefined ? null : [lon, lat];

/** Where the trip goes, or null when that can't be found. */
async function lookUpDestination(destination: string): Promise<GeoapifyResult | null> {
  if (!destination) return null;
  try {
    const [match] = await lookUp(
      "search",
      { text: destination, limit: "1" },
      { next: { revalidate: DESTINATION_CACHE_SECONDS } },
    );
    return match ?? null;
  } catch {
    // Only the order gets worse. If Geoapify is down, the search itself fails.
    return null;
  }
}

async function locateDestination(destination: string): Promise<Position | null> {
  const match = await lookUpDestination(destination);
  return match && positionOf(match);
}

/** Ranks places near this position first; without one, nothing is favored. */
const biasTo = (position: Position | null): Record<string, string> =>
  position ? { bias: `proximity:${position.join()}` } : {};

/** How many places to choose the four from. */
const CANDIDATES = 20;

/**
 * Up to four places matching `text`, those the trip can reach first. It asks
 * twice at once, the second time with the country's name: Geoapify can leave
 * out a famous place, such as Nara Park or Kyoto Station, until the text says
 * where it is. Only when neither answer has the typed name does it look
 * everywhere, as for an airport on the way. The second and third lookup are
 * extra, so `mayLookFurther` can refuse them.
 * Throws when Geoapify can't be reached.
 */
export async function findPlaces(
  text: string,
  destination: string,
  signal?: AbortSignal,
  mayLookFurther: () => boolean = () => true,
): Promise<PlaceSuggestion[]> {
  const trip = await lookUpDestination(destination);
  const near = trip && positionOf(trip);
  const search = (query: string, area: string | null) =>
    lookUp(
      "autocomplete",
      {
        text: query,
        limit: String(CANDIDATES),
        ...(area && { filter: area }),
        ...biasTo(near),
      },
      { signal },
    );
  /** The first answer is enough, so an extra one may fail. */
  const searchMore = (query: string, area: string | null) =>
    search(query, area).catch((error) => {
      if (signal?.aborted) throw error;
      return [];
    });
  // Any spot is as good as another in a country, but not around a city.
  const center = trip?.result_type === "country" ? null : near;
  const ranked = (places: GeoapifyResult[]) => byRelevance(text, places, center);
  const topFour = (places: GeoapifyResult[]) =>
    toSuggestions(withoutRepeats(places)).slice(0, LIMIT);
  const isNamed = (place: GeoapifyResult) => nameMatch(text, place) < NO_MATCH;

  const [area, widerArea] = trip ? areasOf(trip) : [null, null];
  if (!trip || !area) return topFour(ranked(await search(text, null)));

  const answers = await Promise.all([
    search(text, area),
    trip.country && mayLookFurther()
      ? searchMore(`${text}, ${trip.country}`, widerArea)
      : [],
  ]);
  const nearby = ranked(answers.flat());
  if (nearby.some(isNamed) || !mayLookFurther()) return topFour(nearby);

  const anywhere = ranked(await searchMore(text, null));
  if (nearby.length === 0) return topFour(anywhere);
  // The nearby ones can still be right, spelled another way, so two stay on top.
  return topFour([
    ...nearby.slice(0, LIMIT / 2),
    ...anywhere.filter(isNamed),
    ...nearby.slice(LIMIT / 2),
  ]);
}

/** Geoapify can list one place several times, its address written differently. */
function withoutRepeats(places: GeoapifyResult[]): GeoapifyResult[] {
  const kept: GeoapifyResult[] = [];
  for (const place of places) {
    const position = positionOf(place);
    const repeats = kept.some((other) => {
      const otherPosition = positionOf(other);
      return (
        place.name &&
        other.name &&
        simplified(place.name) === simplified(other.name) &&
        position &&
        otherPosition &&
        distanceKm(position, otherPosition) < 1
      );
    });
    if (!repeats) kept.push(place);
  }
  return kept;
}

/**
 * Where to look for a trip's places, as Geoapify filters: around its middle,
 * then as far as the trip may go. A region's places can be a long way from its
 * middle, and a country's middle says nothing.
 */
function areasOf(trip: GeoapifyResult): [first: string | null, wider: string | null] {
  const position = positionOf(trip);
  const around = position && `circle:${position.join()},${NEARBY_KM * 1000}`;
  const country = trip.country_code ? `countrycode:${trip.country_code.toLowerCase()}` : null;
  if (trip.result_type === "country") return [country, country];
  if (trip.result_type === "state") return [around, country ?? around];
  return [around, around];
}

const NO_MATCH = 3;

/** How well a place's name fits what was typed: 0 is the same, 3 not at all. */
function nameMatch(text: string, place: GeoapifyResult): number {
  // After a comma people say where it is ("Nara Park, Nara").
  const typed = simplified(text.split(",")[0]);
  const name = simplified(place.name || place.address_line1 || "");
  if (!typed || !name) return NO_MATCH;
  if (name === typed) return 0;
  if (name.startsWith(typed)) return 1;
  return typed.split(" ").every((word) => ` ${name}`.includes(` ${word}`)) ? 2 : NO_MATCH;
}

/** "Tōdai-ji Temple" and "todai ji temple" are the same name. */
const simplified = (text: string) =>
  plain(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Hotels, shops and car parks named after the sight next to them. */
const NAMED_AFTER_SIGHTS = /^(accommodation|commercial|service|office|parking|rental)\b/;

/**
 * Best name first, then places near the trip's middle, then sights before what
 * is named after them. Of names that only start with the text, the shorter
 * comes first: "Osaka Castle" before "Osaka Castle Access Map". The rest stays
 * in Geoapify's order.
 */
function byRelevance(
  text: string,
  places: GeoapifyResult[],
  center: Position | null,
): GeoapifyResult[] {
  const score = (place: GeoapifyResult) => {
    const match = nameMatch(text, place);
    const position = positionOf(place);
    const isFar = center && position && distanceKm(center, position) > NEARBY_KM;
    const isNamedAfter = NAMED_AFTER_SIGHTS.test(place.category ?? "");
    const words =
      match === 1 ? simplified(place.name || place.address_line1 || "").split(" ").length : 0;
    return match * 400 + (isFar ? 200 : 0) + (isNamedAfter ? 100 : 0) + words;
  };
  return places.toSorted((a, b) => score(a) - score(b));
}

/** Below this, Geoapify advises treating the answer as wrong. */
const MIN_CONFIDENCE = 0.2;

/** The most requests locating one place makes, besides the destination's. */
export const LOCATE_LOOKUPS = 2;

/**
 * The longitude and latitude of a place typed as free text, or null when
 * nothing matches well. Throws when Geoapify can't be reached.
 */
export async function locatePlace(
  text: string,
  destination: string,
): Promise<Position | null> {
  const near = await locateDestination(destination);
  const [match] = await lookUp("search", { text, limit: "1", ...biasTo(near) });
  const { confidence = 1, match_type = "" } = match?.rank ?? {};
  // It knew the city or country but not the place, so the spot is just the
  // middle of town. Asking for the city itself is a full match.
  const onlyNearby = /^match_by_(postcode|city|country)/.test(match_type);
  if (match && !onlyNearby && confidence >= MIN_CONFIDENCE) {
    const position = positionOf(match);
    if (position) return position;
  }

  // That search is made for addresses and can miss a landmark ("Tokyo Tower,
  // Minato") that the suggestions know. So ask those for the name alone, as
  // someone typing it would, and take only the place the text describes.
  const name = text.split(",")[0].trim();
  const named = await lookUp("autocomplete", { text: name, limit: "10", ...biasTo(near) });
  const place = named.find((result) => isDescribedBy(result, text, destination, near));
  return place ? positionOf(place) : null;
}

/** Far enough for a day trip, near enough to not be a namesake elsewhere. */
const NEARBY_KM = 100;

/**
 * Whether `text` is this place's name, alone or followed by where it is. The
 * trip's destination after a name (placeQuery in lib/maps.ts) is only a hint,
 * and people write it their own way ("Washington D.C."), so then the place can
 * be near it, or have its city in its name as the suggestions save it.
 */
function isDescribedBy(
  result: GeoapifyResult,
  text: string,
  destination: string,
  near: Position | null,
): boolean {
  const title = plain((result.name || result.address_line1)?.trim() ?? "");
  const wanted = plain(text.trim());
  if (!title) return false;
  if (wanted === title) return true;
  if (!wanted.startsWith(`${title},`)) return false;

  const rest = wanted.slice(title.length + 1).trim();
  const { city, county, state, country, address_line2 } = result;
  if (rest === plain(destination.trim())) {
    const position = positionOf(result);
    if (near && position && distanceKm(near, position) <= NEARBY_KM) return true;
    if (city && title.includes(plain(city))) return true;
  }
  const area = rest.split(",")[0].trim();
  const around = [city, county, state, country, ...(address_line2?.split(",") ?? [])];
  // Whole words, because a postcode can stand before the city.
  return around.some((part) => part && ` ${plain(part.trim())} `.includes(` ${area} `));
}

function distanceKm([lonA, latA]: Position, [lonB, latB]: Position): number {
  const radians = Math.PI / 180;
  const haversine =
    Math.sin(((latB - latA) * radians) / 2) ** 2 +
    Math.cos(latA * radians) *
      Math.cos(latB * radians) *
      Math.sin(((lonB - lonA) * radians) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(haversine));
}

/** Requests one destination search makes. */
export const DESTINATION_LOOKUPS = 2;

/**
 * Up to four places a trip could go: countries, then cities and regions.
 * Geoapify has no single type for that, so countries are a search of their own.
 */
export async function findDestinations(
  text: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const [countries, areas] = await Promise.all([
    lookUp("autocomplete", { text, type: "country", limit: "2" }, { signal }),
    // More than we show, because this type also returns districts and postcodes.
    lookUp("autocomplete", { text, type: "locality", limit: "10" }, { signal }),
  ]);
  return toDestinations(text, countries, areas);
}

/** Countries where "Portland" or "Springfield" needs a state to be clear. */
const NAMED_BY_STATE = new Set(["us", "ca", "au"]);

const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function toDestinations(
  text: string,
  countries: GeoapifyResult[],
  areas: GeoapifyResult[],
): PlaceSuggestion[] {
  const found = new Map<string, PlaceSuggestion>();
  const add = (title: string | undefined, around: (string | undefined)[], within?: string) => {
    if (!title) return;
    const value = within && within !== title ? `${title}, ${within}` : title;
    if (value.length > MAX_PLACE_LENGTH || found.has(value)) return;
    const detail = [...new Set(around)].filter((name) => name && name !== title);
    found.set(value, { value, title, detail: detail.join(", ") });
  };

  // Fuzzy matches would put an unrelated country above the city someone means.
  const typed = ` ${plain(text.trim())}`;
  for (const { result_type, country } of countries) {
    if (result_type === "country" && country && ` ${plain(country)}`.includes(typed)) {
      add(country, []);
    }
  }
  for (const area of areas) {
    const { result_type, state, country, country_code = "" } = area;
    const byState = NAMED_BY_STATE.has(country_code.toLowerCase());
    if (result_type === "city") {
      const city = area.city ?? area.name;
      if (byState && city && state && plain(city) === plain(state)) {
        // "New York" alone would later be looked up as the state.
        add(`${city} City`, [state, country]);
      } else {
        add(city, [state, country], byState && state ? state : country);
      }
    } else if (result_type === "county") {
      add(area.county ?? area.name, [state, country], byState && state ? state : country);
    } else if (result_type === "state") {
      add(state ?? area.name, [country], country);
    }
  }
  return [...found.values()].slice(0, LIMIT);
}

/**
 * What to show for each result, and the text picking it saves: the place and
 * its city ("Pena Palace, Sintra"), which is enough for "Open in Maps" to find.
 */
export function toSuggestions(results: GeoapifyResult[]): PlaceSuggestion[] {
  const seen = new Set<string>();
  const suggestions: PlaceSuggestion[] = [];
  for (const result of results) {
    const title = (result.name || result.address_line1)?.trim();
    if (!title) continue;
    const detail = result.address_line2?.trim() ?? "";
    const key = `${title}\n${detail}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const city = result.city?.trim();
    const full =
      city && !title.toLowerCase().includes(city.toLowerCase())
        ? `${title}, ${city}`
        : title;
    const value =
      full.length <= MAX_PLACE_LENGTH ? full : title.slice(0, MAX_PLACE_LENGTH);
    suggestions.push({
      value,
      title,
      detail,
      position: positionOf(result) ?? undefined,
      type: typeOfPlace(result.category) ?? undefined,
    });
  }
  return suggestions;
}
