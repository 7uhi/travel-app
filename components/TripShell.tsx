import { CalendarDays, EyeOff, MapPin } from "lucide-react";

import { SaveTrip } from "@/components/offline/SavedTrips";
import { ShareTripButton } from "@/components/ShareTripButton";
import { Faces, MembersButton } from "@/components/trip/MembersButton";
import { LiveUpdates } from "@/components/trip/LiveUpdates";
import { SetDestinationButton } from "@/components/trip/SetDestinationButton";
import { TripActionsMenu } from "@/components/trip/TripActionsMenu";
import { TripFrame, TripHeading, tripDetailClass } from "@/components/trip/TripFrame";
import { RememberTripName } from "@/components/trip/TripLoading";
import { VotePanel } from "@/components/trip/VotePanel";
import { canCreateInvite, canEditTripDetails } from "@/lib/permissions";
import { sectionStatus, tripWhen, type TripTab } from "@/lib/trip-header";
import type { TripHeaderData } from "@/types";

/**
 * The frame around every trip page (TripFrame), filled in with the trip.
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
  const destination = trip.destination ?? "Destination not set";
  const when = tripWhen(trip);

  return (
    <TripFrame
      tripId={sample ? null : trip.id}
      activeTab={activeTab}
      status={status}
      heading={
        <TripHeading title={trip.title}>
          <span className={tripDetailClass}>
            <MapPin size={16} aria-hidden className="shrink-0" />
            <span className="min-w-0">{destination}</span>
            {trip.destination === null && !sample && canEditTripDetails(trip.role) && (
              <SetDestinationButton tripId={trip.id} title={trip.title} tone="header" />
            )}
          </span>
          <span className={tripDetailClass}>
            <CalendarDays size={16} aria-hidden className="shrink-0" />
            {when}
          </span>
          {trip.archivedAt && (
            <span className="flex items-center gap-1.5">
              <EyeOff size={16} aria-hidden className="shrink-0" />
              Hidden from your trips
            </span>
          )}
        </TripHeading>
      }
      controls={
        <>
          {sample ? <Faces members={trip.members} /> : <MembersButton trip={trip} />}
          {!sample && canCreateInvite(trip.role) && <ShareTripButton tripId={trip.id} />}
          {!sample && <TripActionsMenu trip={trip} />}
        </>
      }
      aside={
        activeTab !== "ideas" && (
          <VotePanel tripId={trip.id} sections={trip.sections} className="flex" />
        )
      }
    >
      {!sample && (
        <>
          <LiveUpdates tripId={trip.id} version={trip.version} />
          <SaveTrip tripId={trip.id} renderedAt={Date.now()} />
          <RememberTripName tripId={trip.id} title={trip.title} destination={destination} when={when} />
        </>
      )}
      {children}
    </TripFrame>
  );
}
