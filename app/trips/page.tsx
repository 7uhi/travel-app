import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  Archive,
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  MapPin,
  Users,
} from "lucide-react";

import { getMyProfile } from "@/actions/preferences";
import { getMyTrips } from "@/actions/trip";
import { PROFILE_ONBOARDING_SEEN } from "@/lib/onboarding";
import { PolicyNotice } from "@/components/legal/PolicyNotice";
import { NewTripButton } from "@/components/NewTripButton";
import { TravelProfileCard } from "@/components/preferences/TravelProfileCard";
import {
  ArchivedTrips,
  UnarchiveTripButton,
} from "@/components/trip/UnarchiveTripButton";
import { formatDateRange } from "@/lib/format";
import { tripStatus, type TripStatus } from "@/lib/trip-status";
import type { MyTripSummary } from "@/types";

export const metadata = { title: "Your trips" };

const COVER_COLORS: Record<TripStatus, string> = {
  planning: "bg-magenta",
  upcoming: "bg-brand",
  ongoing: "bg-leaf",
  past: "bg-stone-500",
};

const STATUS_LABELS: Record<TripStatus, string> = {
  planning: "Picking dates",
  upcoming: "Upcoming",
  ongoing: "Happening now",
  past: "Past",
};

export default async function TripsPage() {
  // First sign-in lands here; send them to the profile deck once, then never
  // again whether they finished it or skipped.
  const [profileRes, jar] = await Promise.all([getMyProfile(), cookies()]);
  if (
    profileRes.success &&
    profileRes.data === null &&
    !jar.has(PROFILE_ONBOARDING_SEEN)
  ) {
    redirect("/onboarding?next=/trips");
  }

  const result = await getMyTrips();

  if (!result.success) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="font-display font-bold text-3xl">Something went wrong</h1>
        <p className="mt-3 text-sm text-stone-600">{result.error}</p>
      </main>
    );
  }

  // Hiding a trip only files it away for this member; it stays one click off.
  const trips = result.data.filter((trip) => trip.archivedAt === null);
  const archived = result.data.filter((trip) => trip.archivedAt !== null);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display font-bold text-4xl tracking-tight">Your trips</h1>
        <div className="flex items-center gap-2">
          <Link
            href="/account"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-ink"
          >
            <CircleUserRound className="h-4 w-4" aria-hidden />
            Account
          </Link>
          <NewTripButton />
        </div>
      </div>

      <PolicyNotice />

      {/* The only lasting way back into the profile deck: the sign-up redirect
          fires once and the trip banner disappears as soon as it's answered. */}
      {profileRes.success && <TravelProfileCard profile={profileRes.data} />}

      {trips.length === 0 && archived.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-stone-300 p-12 text-center">
          <p className="font-display font-bold text-2xl">No trips yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-stone-600">
            Create your first trip, then invite your friends to plan it with
            you.
          </p>
        </div>
      ) : trips.length === 0 ? (
        <p className="mt-10 rounded-2xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-600">
          Every trip is archived. Unarchive one below, or start a new trip.
        </p>
      ) : (
        <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((trip) => (
            <TripCard key={trip.id} trip={trip} />
          ))}
        </ul>
      )}

      <ArchivedTrips>
        {archived.length > 0 && (
          <details className="group mt-10">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-full px-1 py-1 text-sm font-medium text-stone-600 transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
              <Archive size={15} aria-hidden />
              Archived ({archived.length})
              <ChevronDown
                size={15}
                aria-hidden
                className="transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="mt-2 text-xs text-stone-600">
              Hidden from your list only — everyone else still sees these trips,
              and you can still open them.
            </p>
            <ul className="mt-3 divide-y divide-stone-200 overflow-hidden rounded-2xl bg-stone-100">
              {archived.map((trip) => (
                <ArchivedTripRow key={trip.id} trip={trip} />
              ))}
            </ul>
          </details>
        )}
      </ArchivedTrips>
    </main>
  );
}

function ArchivedTripRow({ trip }: { trip: MyTripSummary }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Link
        href={`/trips/${trip.id}`}
        className="min-w-0 flex-1 transition-colors hover:text-brand"
      >
        <p className="truncate font-medium">{trip.title}</p>
        <p className="truncate text-xs text-stone-500">
          {trip.destination ?? "Destination TBD"} ·{" "}
          {trip.startDate && trip.endDate
            ? formatDateRange(trip.startDate, trip.endDate)
            : "Dates TBD"}
        </p>
      </Link>
      <UnarchiveTripButton tripId={trip.id} title={trip.title} />
    </li>
  );
}

function TripCard({ trip }: { trip: MyTripSummary }) {
  const status = tripStatus(trip.startDate, trip.endDate);

  return (
    <li>
      <Link
        id={`trip-card-${trip.id}`}
        href={`/trips/${trip.id}`}
        className="block overflow-hidden rounded-2xl bg-stone-100 transition-colors hover:bg-stone-200/60"
      >
        <div
          className={`flex min-h-32 flex-col items-start justify-between gap-4 p-4 text-white ${COVER_COLORS[status]}`}
        >
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink">
            {STATUS_LABELS[status]}
          </span>
          <h2 className="max-w-full font-display text-2xl font-bold leading-tight">
            {trip.title}
          </h2>
        </div>
        <div className="p-4">
          <div className="space-y-1 text-sm text-stone-600">
            <p className="flex items-center gap-1.5">
              <MapPin size={14} className="shrink-0 text-stone-400" />
              {trip.destination ?? "Destination TBD"}
            </p>
            <p className="flex items-center gap-1.5">
              <CalendarDays size={14} className="shrink-0 text-stone-400" />
              {trip.startDate && trip.endDate
                ? formatDateRange(trip.startDate, trip.endDate)
                : "Dates TBD"}
            </p>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5 text-stone-500">
              <Users size={12} className="text-stone-400" />
              {trip.memberCount}{" "}
              {trip.memberCount === 1 ? "member" : "members"}
            </span>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand-dark">
              {trip.role.toLowerCase()}
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}
