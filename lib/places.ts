import type { PlaceSuggestion } from "@/types";

/**
 * Place suggestions for the location fields, from Geoapify. Only the server
 * talks to it, so the key stays private and Geoapify never sees who is typing.
 * Off without GEOAPIFY_API_KEY: the fields are then plain text boxes.
 *
 * The free plan allows 3,000 lookups a day and asks for the credit links shown
 * under the suggestions (components/ui/LocationField.tsx).
 */

const API = "https://api.geoapify.com/v1/geocode";
const TIMEOUT_MS = 4_000;
/** The most that fits above the box in the shortest dialog. */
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
 * Counts one lookup for this person; false once they've had today's share.
 * Kept in memory, so each server instance counts on its own. That stops one
 * account from casually using up everyone's lookups without a database write
 * per keystroke, and the worst case is only that suggestions pause for a day.
 */
export function takeLookup(userId: string, now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10);
  if (lookups.day !== day) lookups = { day, byUser: new Map() };
  const used = lookups.byUser.get(userId) ?? 0;
  if (used >= USER_DAILY_LOOKUPS) return false;
  lookups.byUser.set(userId, used + 1);
  return true;
}

/** The fields we read from a Geoapify result; any of them can be missing. */
interface GeoapifyResult {
  name?: string;
  city?: string;
  address_line1?: string;
  address_line2?: string;
  lat?: number;
  lon?: number;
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

/** Ranks places near the destination first; without a match, nothing is favored. */
async function destinationBias(
  destination: string,
): Promise<Record<string, string>> {
  if (!destination) return {};
  try {
    const [match] = await lookUp(
      "search",
      { text: destination, limit: "1" },
      { next: { revalidate: DESTINATION_CACHE_SECONDS } },
    );
    if (match?.lat === undefined || match.lon === undefined) return {};
    return { bias: `proximity:${match.lon},${match.lat}` };
  } catch {
    // Only the order gets worse. If Geoapify is down, the search itself fails.
    return {};
  }
}

/** Up to four places matching `text`. Throws when Geoapify can't be reached. */
export async function findPlaces(
  text: string,
  destination: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const bias = await destinationBias(destination);
  const results = await lookUp(
    "autocomplete",
    { text, limit: String(LIMIT), ...bias },
    { signal },
  );
  return toSuggestions(results);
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
    suggestions.push({ value, title, detail });
  }
  return suggestions;
}
