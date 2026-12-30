import { isJourney } from "@/lib/bookings";
import { minutes } from "@/lib/day-plan";
import { formatTime } from "@/lib/format";
import { placeQuery } from "@/lib/maps";
import type { BookingType, MapPlace, TripMap } from "@/types";

/** Where a row's location was last found, and the text that was looked up. */
interface Located {
  id: string;
  title: string;
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
  /**
   * Null until the first lookup. For a place picked from the suggestions it's
   * the location itself. A spot from other text is out of date.
   */
  mapQuery: string | null;
}

export interface MapSource {
  destination: string | null;
  days: { date: Date; activities: (Located & { time: Date | null })[] }[];
  bookings: (Located & {
    type: BookingType;
    startDate: Date | null;
    startTime: string | null;
    endDate: Date | null;
  })[];
}

/** The columns to save with a location that may have been picked from the suggestions. */
export function pickedSpot(locationName: string | null, spot?: [number, number] | null) {
  if (!locationName || !spot) return {};
  return { longitude: spot[0], latitude: spot[1], mapQuery: locationName };
}

/** A place on the map, with the text to find it by. */
type Row = MapPlace & { query: string; waiting: boolean };

/**
 * Everything on the trip that has a location, in the order of the plan. An
 * activity has the number the day list gives it. Flights and trains are left
 * out: a pin at the airport back home would zoom the map out to nothing.
 */
export function mapRows({ destination, days, bookings }: MapSource): Row[] {
  const rows: Row[] = [];
  const add = (
    row: Located,
    rest: Pick<MapPlace, "kind" | "number" | "days" | "time">,
  ) => {
    if (!row.locationName) return;
    const query = placeQuery(row.locationName, destination);
    const { latitude, longitude } = row;
    // A picked place stays where it is, whatever the trip's destination.
    const current =
      row.mapQuery === query || (row.mapQuery === row.locationName && latitude !== null);
    rows.push({
      ...rest,
      id: row.id,
      title: row.title,
      locationName: row.locationName,
      position:
        current && latitude !== null && longitude !== null ? [longitude, latitude] : null,
      query,
      waiting: !current,
    });
  };

  days.forEach((day, index) => {
    day.activities
      .map((activity) => ({ activity, time: activity.time && formatTime(activity.time.toISOString()) }))
      .sort((a, b) => minutes(a.time) - minutes(b.time))
      .forEach(({ activity, time }, i) =>
        add(activity, { kind: "ACTIVITY", number: i + 1, days: [index], time }),
      );
  });
  for (const booking of bookings) {
    if (isJourney(booking.type)) continue;
    const start = booking.startDate ?? booking.endDate;
    const end = booking.endDate ?? start;
    add(booking, {
      kind: booking.type,
      number: null,
      // Every day of a stay, as that's where those days start and end.
      days: days.flatMap(({ date }, index) =>
        start && end && date >= start && date <= end ? [index] : [],
      ),
      time: booking.startTime,
    });
  }
  return rows;
}

/** The texts still to look up, each once. */
export const waitingQueries = (rows: Row[]): string[] => [
  ...new Set(rows.filter((row) => row.waiting).map((row) => row.query)),
];

export function toTripMap(rows: Row[]): TripMap {
  return {
    places: rows.map(({ query: _query, waiting: _waiting, ...place }) => place),
    waiting: waitingQueries(rows).length,
  };
}

/** A place that was found. */
export type FoundPlace = MapPlace & { position: [number, number] };

export const isFound = (place: MapPlace): place is FoundPlace => place.position !== null;

/**
 * Groups places whose pins would overlap, so that one pin can stand for them.
 * Each joins the first group it's near, so groups keep the plan's order.
 * `toPixels` is where a position is on the screen, at the map's current zoom,
 * and `pin` the room a pin needs there.
 */
export function groupPins(
  places: FoundPlace[],
  toPixels: (position: [number, number]) => { x: number; y: number },
  pin: { width: number; height: number },
): FoundPlace[][] {
  const groups: { x: number; y: number; places: FoundPlace[] }[] = [];
  for (const place of places) {
    const { x, y } = toPixels(place.position);
    const near = groups.find(
      (group) => Math.abs(group.x - x) < pin.width && Math.abs(group.y - y) < pin.height,
    );
    if (near) near.places.push(place);
    else groups.push({ x, y, places: [place] });
  }
  return groups.map((group) => group.places);
}

/** Whether a group is in one place, so zooming in wouldn't split it. */
export function isOneSpot(places: FoundPlace[]): boolean {
  // About ten meters.
  const spot = ({ position }: FoundPlace) => position.map((degrees) => degrees.toFixed(4)).join();
  return places.every((place) => spot(place) === spot(places[0]));
}
