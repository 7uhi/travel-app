import { notFound } from "next/navigation";

import { getIdeas } from "@/actions/activity-ideas";
import { getTripAiSetting } from "@/actions/ai-settings";
import { getPolls } from "@/actions/polls";
import { getTripDays, getTripHeader } from "@/actions/trip";
import { auth } from "@/auth";
import { LoadError } from "@/components/LoadError";
import { TripHeader } from "@/components/TripHeader";
import { AddIdeaButton } from "@/components/ideas/AddIdeaButton";
import { AiAgreement } from "@/components/ideas/AiAgreement";
import { AiSuggestions } from "@/components/ideas/AiSuggestions";
import { IdeaCard } from "@/components/ideas/IdeaCard";
import { NewPollButton } from "@/components/polls/NewPollButton";
import { PollCard } from "@/components/polls/PollCard";
import { isAiSuggestionsEnabled } from "@/lib/ai/config";

export const metadata = { title: "Ideas & polls" };

export default async function TripIdeasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tripRes, ideasRes, daysRes, pollsRes] = await Promise.all([
    getTripHeader(id),
    getIdeas(id),
    getTripDays(id),
    getPolls(id),
  ]);

  if (!tripRes.success) {
    if (tripRes.error === "Trip not found.") notFound();
    return <LoadError message={tripRes.error} />;
  }
  if (!ideasRes.success) return <LoadError message={ideasRes.error} />;
  if (!daysRes.success) return <LoadError message={daysRes.error} />;

  if (!pollsRes.success) return <LoadError message={pollsRes.error} />;

  const trip = tripRes.data;
  const ideas = ideasRes.data;
  const aiSetting = isAiSuggestionsEnabled()
    ? await getTripAiSetting(id)
    : null;
  const ai =
    aiSetting?.success && aiSetting.data.suggestionsEnabled
      ? aiSetting.data
      : null;
  const session = await auth();
  const currentUserId = session?.user?.id ?? null;
  const canEdit = trip.role === "OWNER" || trip.role === "EDITOR";

  const days = daysRes.data.map((d) => ({ id: d.id, date: d.date }));

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <TripHeader trip={trip} activeTab="ideas" />

      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl">Polls</h2>
          {canEdit && <NewPollButton tripId={trip.id} />}
        </div>
        {pollsRes.data.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-sm text-stone-500">
            {canEdit
              ? "No polls yet. Ask the group something, like where to stay."
              : "No polls yet. When someone starts one, you can vote on it here."}
          </div>
        ) : (
          <ul className="space-y-3">
            {pollsRes.data.map((poll) => (
              <PollCard
                key={poll.id}
                poll={poll}
                currentUserId={currentUserId}
                memberCount={trip.memberCount}
                canEdit={canEdit}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl">Activity ideas</h2>
          {canEdit && (
            <AddIdeaButton
              tripId={trip.id}
              currency={trip.currency}
              destination={trip.destination}
            />
          )}
        </div>

        {ai ? (
          <div className="mb-4">
            {ai.youAgreed ? (
              <AiSuggestions
                tripId={trip.id}
                canApply={canEdit}
                currency={trip.currency}
                membersNotIncluded={ai.membersNotIncluded}
              />
            ) : (
              <section
                aria-label="AI suggestions notice"
                className="mt-6 rounded-2xl border border-dashed border-stone-300 bg-white/60 p-5"
              >
                <h3 className="font-display text-lg">AI suggestions are on</h3>
                <AiAgreement tripId={trip.id} setting={ai} />
              </section>
            )}
          </div>
        ) : (
          isAiSuggestionsEnabled() &&
          trip.role === "OWNER" && (
            <p className="mb-4 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">
              AI suggestions are off for this trip. The owner can turn them
              on from Preferences after reviewing what would be shared.
            </p>
          )
        )}

        {ideas.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-sm text-stone-500">
            {canEdit
              ? "No ideas yet. Add one and let the group vote."
              : "No ideas yet. When someone adds one, you can vote on it here."}
          </div>
        ) : (
          <ul className="space-y-3">
            {ideas.map((idea) => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                currentUserId={currentUserId}
                canEdit={canEdit}
                currency={trip.currency}
                destination={trip.destination}
                days={days}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
