import { CalendarPlus } from "lucide-react";

import { AvailabilityPlanner } from "@/components/availability/AvailabilityPlanner";
import { ItineraryList } from "@/components/ItineraryList";
import { TripShell } from "@/components/TripShell";
import { PreferencesBanner } from "@/components/preferences/PreferencesBanner";
import { BudgetPanel } from "@/components/trip/BudgetPanel";
import { PlanSwitch } from "@/components/trip/PlanSwitch";
import { VotePanel } from "@/components/trip/VotePanel";
import { itineraryTotals } from "@/lib/trip-header";
import type { Booking, TripAvailability, TripHeaderData, TripWithDays } from "@/types";

/**
 * The Plan page: the day-by-day plan — or, while
 * the group is still picking dates, the availability poll in its place. The
 * only section that needs the full itinerary (`trip`); the header renders
 * from the same TripHeaderData as every other tab.
 */
export function TripDashboard({
  trip,
  header = null,
  availability = null,
  currentUserId = null,
  preferencesNudge = null,
  bookings = [],
  hasMap = false,
}: {
  trip: TripWithDays;
  /** From getTripHeader; missing for the static /preview sample. */
  header?: TripHeaderData | null;
  /** The date poll; only provided (and shown) while the trip has no dates. */
  availability?: TripAvailability | null;
  currentUserId?: string | null;
  /** Which deck the viewer still owes, or null when they're all set. */
  preferencesNudge?: "profile" | "trip" | null;
  /** The bookings this person can see, shown on their days. */
  bookings?: Booking[];
  /** Whether the plan can also be seen on a map. */
  hasMap?: boolean;
}) {
  const summary = header ?? headerFromTrip(trip);

  const sample = header === null;

  return (
    <TripShell trip={summary} activeTab="plan" sample={sample}>
      {preferencesNudge && <PreferencesBanner tripId={trip.id} kind={preferencesNudge} />}
      {/* Wider screens have this beside the plan (TripShell). */}
      <VotePanel tripId={trip.id} sections={summary.sections} className="mb-5 flex md:hidden" />

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start xl:gap-7">
        <div className="min-w-0">
          {trip.startDate && trip.endDate ? (
            <>
              <h2 className="sr-only">Plan</h2>
              {hasMap && <PlanSwitch tripId={trip.id} view="list" />}
              <ItineraryList
                days={trip.days}
                bookings={bookings}
                bookingsHref={sample ? null : `/trips/${trip.id}/bookings`}
                initialDay={todayIndex(trip.days)}
                currency={trip.currency}
                destination={trip.destination}
                canEdit={summary.role === "OWNER" || summary.role === "EDITOR"}
              />
            </>
          ) : (
            <>
              <h2 className="mb-4 font-display font-bold text-2xl">Find dates</h2>
              {availability ? (
                <AvailabilityPlanner
                  tripId={trip.id}
                  availability={availability}
                  members={trip.members}
                  currentUserId={currentUserId}
                  isOwner={summary.role === "OWNER"}
                />
              ) : (
                <p className="rounded-2xl bg-stone-100 p-5 text-sm text-stone-600">
                  The availability poll couldn't be loaded. Refresh to try again.
                </p>
              )}
            </>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-start gap-x-6 gap-y-4 xl:sticky xl:top-6 xl:mt-0 xl:gap-3">
          <div className="min-w-0 max-w-md flex-[1_1_18rem] xl:basis-full">
            <BudgetPanel trip={summary} />
          </div>
          {/* Not in the sample trip, which has nothing to download. A plain
                link: <Link> would prefetch the file. */}
          {!sample && trip.startDate && (
            <a
              href={`/trips/${trip.id}/calendar`}
              className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-stone-100 px-5 xl:w-full text-sm font-semibold transition-colors hover:bg-stone-200"
            >
              <CalendarPlus size={17} aria-hidden />
              Add to calendar
            </a>
          )}
        </div>
      </div>
    </TripShell>
  );
}

/** Today's place among the days, for a trip that's underway; otherwise the first day. */
function todayIndex(days: { date: string }[]): number {
  const today = new Date().toISOString().slice(0, 10);
  return Math.max(
    0,
    days.findIndex((day) => day.date.slice(0, 10) === today),
  );
}

/** Header data for a trip that only exists as a full itinerary (the demo). */
function headerFromTrip(trip: TripWithDays): TripHeaderData {
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    windowStart: trip.windowStart,
    windowEnd: trip.windowEnd,
    durationDays: trip.durationDays,
    totalBudget: trip.totalBudget,
    currency: trip.currency,
    role: "VIEWER",
    archivedAt: null,
    memberCount: trip.members.length,
    ownerName: trip.members.find((m) => m.role === "OWNER")?.user.name ?? null,
    ...itineraryTotals(trip.days),
    spentCents: null,
    members: trip.members.map(({ user }) => ({ id: user.id, name: user.name, image: user.image })),
    sections: null,
  };
}
