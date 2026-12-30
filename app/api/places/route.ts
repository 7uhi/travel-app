import {
  arePlaceSuggestionsEnabled,
  DESTINATION_LOOKUPS,
  findDestinations,
  findPlaces,
  MAX_PLACE_LENGTH,
  MIN_PLACE_QUERY,
  takeLookup,
} from "@/lib/places";
import { reportError } from "@/lib/report-error";
import { currentUserId } from "@/lib/session";

const MAX_DESTINATION_LENGTH = 200;

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/**
 * Suggestions while someone types a location or destination. A route rather than a server
 * action, because actions run one at a time and can't be cancelled. POST keeps
 * what people type out of the hosting provider's request logs.
 */
export async function POST(request: Request) {
  if (!arePlaceSuggestionsEnabled()) {
    return Response.json({ suggestions: [] }, { status: 404 });
  }
  // Signed-in people only, so strangers can't use up the daily lookups.
  const userId = await currentUserId();
  if (!userId) {
    return Response.json({ suggestions: [] }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const { kind, text, destination } = (body ?? {}) as Record<string, unknown>;
  const query = clean(text, MAX_PLACE_LENGTH);
  if (query.length < MIN_PLACE_QUERY) return Response.json({ suggestions: [] });
  const forDestination = kind === "destination";
  if (!takeLookup(userId, forDestination ? DESTINATION_LOOKUPS : 1)) {
    return Response.json({ suggestions: [] }, { status: 429 });
  }

  try {
    const suggestions = forDestination
      ? await findDestinations(query, request.signal)
      : await findPlaces(
          query,
          clean(destination, MAX_DESTINATION_LENGTH),
          request.signal,
          () => takeLookup(userId),
        );
    return Response.json({ suggestions });
  } catch (error) {
    // The person typed on, so this answer is no longer wanted.
    if (!request.signal.aborted) reportError("findPlaces", error);
    return Response.json({ suggestions: [] }, { status: 502 });
  }
}
