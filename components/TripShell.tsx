import Link from "next/link";
import { CalendarDays, ChevronLeft, EyeOff, MapPin } from "lucide-react";

import { TopNav } from "@/components/HomeTabs";
import { SaveTrip } from "@/components/offline/SavedTrips";
import { ShareTripButton } from "@/components/ShareTripButton";
import { Faces, MembersButton } from "@/components/trip/MembersButton";
import { SectionList } from "@/components/trip/SectionList";
import { SetDestinationButton } from "@/components/trip/SetDestinationButton";
import { TripActionsMenu } from "@/components/trip/TripActionsMenu";
import { TripTabBar } from "@/components/trip/TripTabBar";
import { VotePanel } from "@/components/trip/VotePanel";
import { canCreateInvite, canEditTripDetails } from "@/lib/permissions";
import { sectionStatus, tripWhen, type TripTab } from "@/lib/trip-header";
import type { TripHeaderData } from "@/types";

/**
 * The frame around every trip page: the trip's name and controls on top, and
 * its sections in a list on the left, or in a bar at the bottom of a phone.
 * Renders only from TripHeaderData (getTripHeader), so every section shows
 * the same figures for the same trip.
 */
export function TripShell({
  trip,
  activeTab,
  sample = false,
  children,
}: {
  trip: TripHeaderData;
  activeTab: TripTab;
  /** The /preview trip: no sections or controls, as there's no real trip behind it. */
  sample?: boolean;
  children: React.ReactNode;
}) {
  const status = sectionStatus(trip);

  return (
    <div
      className={`mx-auto px-4 pt-4 sm:px-6 md:pb-14 md:pt-4 ${
        // The sample has no section list beside it, so it needs less room.
        sample ? "max-w-3xl pb-10" : "max-w-5xl pb-28"
      }`}
    >
      {!sample && <SaveTrip tripId={trip.id} renderedAt={Date.now()} />}
      {!sample && <TopNav activeTab="trips" within />}

      {/* On a phone the controls share the first row with the way back, so the
          trip's name gets the full width below them. */}
      <header
        className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] ${
          sample ? "" : "md:mt-7 md:grid-cols-[minmax(0,1fr)_auto]"
        }`}
      >
        <Link
          href={sample ? "/" : "/trips"}
          aria-label={sample ? "Back to the home page" : "All trips"}
          className={`-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-stone-100 sm:mt-0.5 ${
            // The tabs above it lead there on wider screens.
            sample ? "" : "md:hidden"
          }`}
        >
          <ChevronLeft size={24} aria-hidden />
        </Link>
        <div className="order-3 col-span-2 mt-1.5 min-w-0 sm:order-none sm:col-span-1 sm:mt-0">
          <h1 className="sm:pt-0.5 font-display text-[1.75rem] font-bold leading-tight sm:text-4xl">
            {trip.title}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-stone-600">
            <span className="flex min-w-0 max-w-full items-center gap-1.5">
              <MapPin size={16} aria-hidden className="shrink-0" />
              <span className="min-w-0">{trip.destination ?? "Destination not set"}</span>
              {trip.destination === null && !sample && canEditTripDetails(trip.role) && (
                <SetDestinationButton tripId={trip.id} title={trip.title} tone="header" />
              )}
            </span>
            <span className="flex min-w-0 max-w-full items-center gap-1.5">
              <CalendarDays size={16} aria-hidden className="shrink-0" />
              {tripWhen(trip)}
            </span>
            {trip.archivedAt && (
              <span className="flex items-center gap-1.5">
                <EyeOff size={16} aria-hidden className="shrink-0" />
                Hidden from your trips
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 sm:pt-0.5">
          {sample ? <Faces members={trip.members} /> : <MembersButton trip={trip} />}
          {!sample && canCreateInvite(trip.role) && <ShareTripButton tripId={trip.id} />}
          {!sample && <TripActionsMenu trip={trip} />}
        </div>
      </header>

      {sample ? (
        <main className="mt-6">{children}</main>
      ) : (
        <div className="mt-5 md:mt-6 md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="hidden space-y-5 md:sticky md:top-6 md:block">
            <nav aria-label="Trip sections">
              <SectionList tripId={trip.id} activeTab={activeTab} status={status} />
            </nav>
            {activeTab !== "ideas" && (
              <VotePanel tripId={trip.id} sections={trip.sections} className="flex" />
            )}
          </div>
          <main className="min-w-0">{children}</main>
        </div>
      )}

      {!sample && <TripTabBar tripId={trip.id} activeTab={activeTab} status={status} />}
    </div>
  );
}
