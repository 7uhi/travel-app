"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, WifiOff } from "lucide-react";

import { BookingCard } from "@/components/bookings/BookingCard";
import { ItineraryList } from "@/components/ItineraryList";
import { LocalTime } from "@/components/polls/LocalTime";
import { primaryButtonClass } from "@/components/ui/form";
import { todayIndex } from "@/lib/day-plan";
import { formatDateRange } from "@/lib/format";
import { savedTrips, type SavedTrip } from "@/lib/saved-trips";
import { tripStatus } from "@/lib/trip-status";

/**
 * The trips saved on this device, for when a page can't load. The address is
 * still the one that was asked for, so a trip's address shows that trip.
 * Links are plain ones: <Link> would ask the server for the page first.
 */
export function OfflineTrips() {
  const [trips, setTrips] = useState<SavedTrip[] | null>(null);

  useEffect(() => {
    savedTrips().then(setTrips, () => setTrips([]));
  }, []);

  if (!trips) return null;
  const [, section, tripId, page] = window.location.pathname.split("/");
  const trip = section === "trips" && trips.find(({ id }) => id === tripId);
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-4 sm:px-6">
      {trip ? (
        <Trip trip={trip} startOn={page === "bookings" ? "bookings" : "plan"} />
      ) : (
        <TripList trips={trips} />
      )}
    </div>
  );
}

function NoInternet({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-stone-100 p-4">
      <WifiOff size={20} aria-hidden className="shrink-0" />
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-semibold">No internet</p>
        <p className="text-sm text-stone-600">{children}</p>
      </div>
      <button type="button" onClick={() => window.location.reload()} className={primaryButtonClass}>
        Try again
      </button>
    </div>
  );
}

function TripList({ trips }: { trips: SavedTrip[] }) {
  const isPast = (trip: SavedTrip) => tripStatus(trip.startDate, trip.endDate) === "past";
  // The next trip first, and past ones at the end.
  const sorted = trips.toSorted(
    (a, b) =>
      Number(isPast(a)) - Number(isPast(b)) || (a.startDate ?? "9").localeCompare(b.startDate ?? "9"),
  );
  return (
    <main>
      <h1 className="mb-5 mt-2 font-display text-3xl font-bold tracking-tight">Saved trips</h1>
      <NoInternet>
        {trips.length > 0
          ? "You can still read these trips, which are saved on this device."
          : "No trips are saved on this device yet. Open one while you have internet, and it'll be here next time you don't."}
      </NoInternet>
      <ul className="mt-5 space-y-3">
        {sorted.map((trip) => (
          <li key={trip.id}>
            <a
              href={`/trips/${encodeURIComponent(trip.id)}`}
              className="flex items-center gap-3 rounded-2xl bg-stone-100 p-5 transition-colors hover:bg-stone-200/60"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-display text-xl font-bold">{trip.title}</span>
                <WhereAndWhen trip={trip} />
              </span>
              <ChevronRight size={20} aria-hidden className="shrink-0" />
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Trip({ trip, startOn }: { trip: SavedTrip; startOn: "plan" | "bookings" }) {
  const [view, setView] = useState(startOn);
  return (
    <>
      <header className="flex items-start gap-2">
        <a
          href="/trips"
          aria-label="Saved trips"
          className="-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-stone-100"
        >
          <ChevronLeft size={24} aria-hidden />
        </a>
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] font-bold leading-tight sm:text-4xl">{trip.title}</h1>
          <WhereAndWhen trip={trip} />
        </div>
      </header>

      <main className="mt-5">
        <NoInternet>
          Saved <LocalTime iso={trip.savedAt} />. You can&apos;t make changes until you&apos;re back
          online.
        </NoInternet>

        <div
          role="group"
          aria-label="Show"
          className="my-4 flex gap-1 rounded-xl bg-stone-200/70 p-1 md:max-w-60"
        >
          {(["plan", "bookings"] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={view === name}
              onClick={() => setView(name)}
              className="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium capitalize text-stone-600 transition-colors hover:text-ink aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-sm dark:aria-pressed:bg-stone-300"
            >
              {name}
            </button>
          ))}
        </div>

        {view === "plan" ? (
          trip.startDate ? (
            <ItineraryList
              days={trip.days}
              bookings={trip.bookings}
              initialDay={todayIndex(trip.days)}
              currency={trip.currency}
              destination={trip.destination}
            />
          ) : (
            <Empty>The group is still picking dates, so there&apos;s no plan yet.</Empty>
          )
        ) : trip.bookings.length > 0 ? (
          <ul className="space-y-3">
            {trip.bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                destination={trip.destination}
                currency={trip.currency}
                readOnly
              />
            ))}
          </ul>
        ) : (
          <Empty>No bookings yet.</Empty>
        )}
      </main>
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-600">
      {children}
    </p>
  );
}

function WhereAndWhen({ trip }: { trip: SavedTrip }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-stone-600">
      <span className="flex min-w-0 items-center gap-1.5">
        <MapPin size={16} aria-hidden className="shrink-0" />
        {trip.destination ?? "Destination not set"}
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        <CalendarDays size={16} aria-hidden className="shrink-0" />
        {trip.startDate && trip.endDate ? formatDateRange(trip.startDate, trip.endDate) : "Dates not set"}
      </span>
    </span>
  );
}
