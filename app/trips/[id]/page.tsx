import { notFound } from "next/navigation";

import { getTripAvailability } from "@/actions/availability";
import { getBookings } from "@/actions/bookings";
import { getCommentCounts } from "@/actions/comments";
import { getMyPreferenceStatus, getTripPreferences } from "@/actions/preferences";
import { getTripById, getTripHeader } from "@/actions/trip";
import { auth } from "@/auth";
import { LoadError } from "@/components/LoadError";
import { TripDashboard } from "@/components/TripDashboard";
import { arePlaceSuggestionsEnabled } from "@/lib/places";
import { skipNotes } from "@/lib/preference-summary";

export default async function TripPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The itinerary tab is the one section that shows the full day plan.
  const [headerRes, result, bookingsRes, preferencesRes, commentsRes] = await Promise.all([
    getTripHeader(id),
    getTripById(id),
    getBookings(id),
    getTripPreferences(id),
    getCommentCounts(id),
  ]);

  if (!headerRes.success) {
    if (headerRes.error === "Trip not found.") notFound();
    return <LoadError message={headerRes.error} />;
  }
  if (!result.success) {
    if (result.error === "Trip not found.") notFound();
    return <LoadError message={result.error} />;
  }

  const session = await auth();
  const currentUserId = session?.user?.id ?? null;

  // The date poll only matters while the trip has no dates yet.
  let availability = null;
  if (result.data.startDate === null) {
    const availabilityResult = await getTripAvailability(id);
    if (availabilityResult.success) availability = availabilityResult.data;
  }

  /*
   * The nudge only matters until the viewer has answered, and it points at
   * whichever deck is missing: the account-level profile comes first because
   * the trip deck's defaults are drawn from it.
   */
  const statusRes = await getMyPreferenceStatus(id);
  const preferencesNudge = !statusRes.success
    ? null
    : !statusRes.data.hasProfile
      ? "profile"
      : !statusRes.data.hasTripPreference
        ? "trip"
        : null;

  return (
    <TripDashboard
      trip={result.data}
      header={headerRes.data}
      availability={availability}
      currentUserId={currentUserId}
      // The plan is still worth showing if these fail to load.
      bookings={bookingsRes.success ? bookingsRes.data : []}
      skipNotes={preferencesRes.success ? skipNotes(preferencesRes.data, currentUserId) : undefined}
      comments={commentsRes.success ? commentsRes.data : {}}
      preferencesNudge={preferencesNudge}
      hasMap={arePlaceSuggestionsEnabled()}
    />
  );
}
