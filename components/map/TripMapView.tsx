"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

import { locateTripPlaces } from "@/actions/trip-map";
import { MapCanvas } from "@/components/map/MapCanvas";
import { dayColor } from "@/lib/day-plan";
import { formatMonthDay, formatWeekday } from "@/lib/format";
import { mapsSearchUrl } from "@/lib/maps";
import { isFound } from "@/lib/trip-map";
import type { MapPlace, TripMap } from "@/types";

/** Between rounds of lookups, to stay under Geoapify's five a second. */
const PAUSE_MS = 1_000;

export function TripMapView({
  tripId,
  destination,
  days,
  initial,
}: {
  tripId: string;
  destination: string | null;
  /** ISO dates of the trip's days. */
  days: string[];
  initial: TripMap;
}) {
  // The page is sent again when the trip changes, with a new `initial`.
  const key = JSON.stringify(initial);
  const [located, setLocated] = useState({ key, map: initial });
  const map = located.key === key ? located.map : initial;
  /** The `initial` whose places were all looked up. */
  const [lookedUp, setLookedUp] = useState<string | null>(null);
  const looking = initial.waiting > 0 && lookedUp !== key;
  /** The day shown, or null for the whole trip. */
  const [day, setDay] = useState<number | null>(null);
  /** Ids of the places in the card. */
  const [selected, setSelected] = useState<string[]>([]);
  const [broken, setBroken] = useState(false);

  // Finds the places nobody has looked up yet, a few at a time.
  useEffect(() => {
    if (initial.waiting === 0) return;
    let stopped = false;
    void (async () => {
      let waiting = initial.waiting;
      while (waiting > 0 && !stopped) {
        const result = await locateTripPlaces(tripId).catch(() => null);
        if (stopped) return;
        if (!result?.success) break;
        setLocated({ key, map: result.data });
        // Someone may be adding places meanwhile; don't go on forever.
        if (result.data.waiting >= waiting) break;
        waiting = result.data.waiting;
        if (waiting > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
      if (!stopped) setLookedUp(key);
    })();
    return () => {
      stopped = true;
    };
  }, [tripId, key, initial.waiting]);

  if (map.places.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-600">
        Nothing to show yet. Activities and bookings appear here once they have a location.
      </p>
    );
  }

  const onDay = map.places.filter((place) => day === null || place.days.includes(day));
  const found = onDay.filter(isFound);
  const missing = onDay.filter((place) => !isFound(place));
  const open = found.filter((place) => selected.includes(place.id));
  const dayNames = days.map(
    (date) => `${formatWeekday(date, "short")} ${new Date(date).getUTCDate()}`,
  );
  const links = (places: MapPlace[]) => (
    <PlaceLinks places={places} days={days} destination={destination} />
  );

  return (
    <>
      <div
        role="group"
        aria-label="Days on the map"
        className="relative -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:px-0"
      >
        <DayButton pressed={day === null} onClick={() => setDay(null)} color="">
          All days
        </DayButton>
        {days.map((date, index) => (
          <DayButton
            key={date}
            pressed={day === index}
            onClick={() => setDay(index)}
            color={dayColor(index)}
          >
            {dayNames[index]}
          </DayButton>
        ))}
      </div>

      {broken ? (
        <div className="rounded-2xl bg-stone-100 p-5">
          <p className="mb-3 text-sm text-stone-600">
            The map couldn&apos;t load. You can still open each place in Google Maps.
          </p>
          {links(onDay)}
        </div>
      ) : (
        <div className="relative isolate h-[calc(100dvh-24.5rem)] min-h-72 overflow-hidden rounded-3xl bg-stone-100 md:h-[calc(100dvh-19rem)] md:min-h-96">
          <MapCanvas
            places={found}
            day={day}
            dayNames={dayNames}
            selected={open}
            onSelect={setSelected}
            onBroken={() => setBroken(true)}
          />
          {found.length === 0 && !looking && (
            <p className="absolute inset-x-4 top-4 rounded-2xl bg-card p-3 text-center text-sm shadow-lg">
              {day === null ? "None of your places were found." : "No places on this day."}
            </p>
          )}
          {open.length > 0 && (
            <div
              key={open[0].id}
              // On a small phone the bottom of the map is behind the tab bar.
              ref={(card) => card?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
              className="absolute inset-x-3 bottom-3 scroll-mb-28 md:bottom-4 md:scroll-mb-6 max-h-[60%] overflow-y-auto rounded-2xl bg-card p-4 pr-12 text-ink shadow-xl md:left-4 md:right-auto md:w-80"
            >
              {links(open)}
              <button
                type="button"
                onClick={() => setSelected([])}
                aria-label="Close"
                className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-full text-stone-600 transition-colors hover:bg-stone-200"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
          )}
        </div>
      )}

      {!broken && (
        <p className="mt-2 text-xs text-stone-600">
          Map by <CreditLink href="https://openfreemap.org">OpenFreeMap</CreditLink>,{" "}
          <CreditLink href="https://www.openmaptiles.org/">© OpenMapTiles</CreditLink>, data
          from <CreditLink href="https://www.openstreetmap.org/copyright">OpenStreetMap</CreditLink>.
          Places by <CreditLink href="https://www.geoapify.com/">Geoapify</CreditLink>.
        </p>
      )}

      <p role="status" className={looking ? "mt-3 text-sm text-stone-600" : "sr-only"}>
        {looking ? "Finding your places…" : ""}
      </p>
      {!looking && !broken && missing.length > 0 && (
        <section className="mt-5 rounded-2xl bg-stone-100 p-5">
          <h3 className="font-display text-lg font-bold">Not on the map</h3>
          <p className="mb-3 mt-0.5 text-sm text-stone-600">
            {map.waiting > 0
              ? "Some places haven't been found yet. Try again later."
              : "These couldn't be found. A fuller location helps, such as a street and city."}
          </p>
          {links(missing)}
        </section>
      )}
    </>
  );
}

function DayButton({
  pressed,
  onClick,
  color,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`${color} min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
        color
          ? "bg-(--day-tint) text-(--day) aria-pressed:bg-(--day) aria-pressed:text-page"
          : "bg-stone-100 aria-pressed:bg-ink aria-pressed:text-page"
      }`}
    >
      {children}
    </button>
  );
}

/** The services ask to be named with a link. */
function CreditLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className="underline hover:text-ink">
      {children}
    </a>
  );
}

/** What each place is, when, and a link to it in Google Maps. */
function PlaceLinks({
  places,
  days,
  destination,
}: {
  places: MapPlace[];
  days: string[];
  destination: string | null;
}) {
  return (
    <ul className="space-y-3">
      {places.map((place) => (
        <li key={place.id} className="min-w-0">
          <p className="font-semibold leading-snug">{place.title}</p>
          <p className="text-sm text-stone-600">{when(place, days)}</p>
          <a
            href={mapsSearchUrl(place.locationName, destination)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-brand underline-offset-2 hover:underline"
          >
            {place.locationName}
            <span className="sr-only"> (open in Google Maps)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** "Saturday, Jun 1, 10:00", or "Jun 1 to Jun 3" for a stay. */
function when({ days: on, time }: MapPlace, dates: string[]): string {
  if (on.length === 0) return "";
  const first = dates[on[0]];
  if (on.length > 1) {
    return `${formatMonthDay(first)} to ${formatMonthDay(dates[on[on.length - 1]])}`;
  }
  return [`${formatWeekday(first)}, ${formatMonthDay(first)}`, time].filter(Boolean).join(", ");
}
