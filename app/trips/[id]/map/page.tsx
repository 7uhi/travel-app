import { notFound, redirect } from "next/navigation";

import { getTripHeader } from "@/actions/trip";
import { getTripMap } from "@/actions/trip-map";
import { LoadError } from "@/components/LoadError";
import { TripMapView } from "@/components/map/TripMapView";
import { PlanToolbar } from "@/components/trip/PlanToolbar";
import { TripShell } from "@/components/TripShell";
import { dayDatesBetween } from "@/lib/dates";
import { arePlaceSuggestionsEnabled } from "@/lib/places";

export const metadata = { title: "Map" };

/** The plan on a map: every activity and booking that has a location. */
export default async function TripMapPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tripRes, mapRes] = await Promise.all([getTripHeader(id), getTripMap(id)]);

  if (!tripRes.success) {
    if (tripRes.error === "Trip not found.") notFound();
    return <LoadError message={tripRes.error} />;
  }
  if (!mapRes.success) return <LoadError message={mapRes.error} />;

  const trip = tripRes.data;
  // Without dates the plan is still the date poll.
  if (!trip.startDate || !trip.endDate || !arePlaceSuggestionsEnabled()) {
    redirect(`/trips/${id}`);
  }

  return (
    <TripShell trip={trip} activeTab="plan">
      <h2 className="sr-only">Map</h2>
      <PlanToolbar tripId={id} view="map" hasMap />
      <TripMapView
        tripId={id}
        destination={trip.destination}
        days={dayDatesBetween(new Date(trip.startDate), new Date(trip.endDate)).map((date) =>
          date.toISOString(),
        )}
        initial={mapRes.data}
      />
    </TripShell>
  );
}
