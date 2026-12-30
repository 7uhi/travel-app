import { notFound } from "next/navigation";

import { getMyPreferences } from "@/actions/preferences";
import { getTripHeader } from "@/actions/trip";
import { LoadError } from "@/components/LoadError";
import { PreferenceForm } from "@/components/preferences/PreferenceForm";
import { currentUserId } from "@/lib/session";

export const metadata = { title: "Your answers" };

/**
 * The trip questions: what this member wants out of this trip specifically.
 * Questions that also exist on their travel profile start from their usual
 * answer, so they only touch what's different this time.
 *
 * Deliberately renders without TripHeader: it's a focused full-page flow a
 * member lands on right after joining, and every question is skippable.
 */
export default async function PreferenceOnboardingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tripRes, mineRes, userId] = await Promise.all([
    getTripHeader(id),
    getMyPreferences(id),
    currentUserId(),
  ]);

  if (!tripRes.success) {
    if (tripRes.error === "Trip not found.") notFound();
    return <LoadError message={tripRes.error} />;
  }
  if (!mineRes.success) return <LoadError message={mineRes.error} />;

  const trip = tripRes.data;
  if (!userId) notFound();

  return (
    <main className="mx-auto max-w-5xl px-4 pt-3 pb-12 sm:px-6">
      <PreferenceForm
        mode="trip"
        title="Your answers"
        description={`Just for ${trip.title}. Skip anything you like.`}
        userId={userId}
        tripId={trip.id}
        destination={trip.destination}
        profile={mineRes.data.profile}
        tripPreference={mineRes.data.trip}
        returnTo={`/trips/${trip.id}/preferences`}
      />
    </main>
  );
}
