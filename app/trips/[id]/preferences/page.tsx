import Link from "next/link";
import { notFound } from "next/navigation";

import { getTripAiSetting } from "@/actions/ai-settings";
import { getTripPreferences } from "@/actions/preferences";
import { getTripHeader } from "@/actions/trip";
import { auth } from "@/auth";
import { LoadError } from "@/components/LoadError";
import { TripShell } from "@/components/TripShell";
import { AiSettingsPanel } from "@/components/preferences/AiSettingsPanel";
import { ConflictList } from "@/components/preferences/ConflictList";
import { GroupConsensusPanel } from "@/components/preferences/GroupConsensusPanel";
import { AnswersTable } from "@/components/preferences/AnswersTable";
import { NeedsList } from "@/components/preferences/NeedsList";
import { PeopleView } from "@/components/preferences/PeopleView";
import { PersonAnswers } from "@/components/preferences/PersonAnswers";
import { ResetTripPreferencesButton } from "@/components/preferences/ResetTripPreferencesButton";
import { isAiSuggestionsEnabled } from "@/lib/ai/config";
import { canEditTripDetails } from "@/lib/permissions";
import { noAnswersText, readAnswers } from "@/lib/person-answers";
import {
  aggregateGroupProfile,
  aggregateTripPreferences,
  findPreferenceConflicts,
  findTripConflicts,
  resolveEffectiveProfile,
} from "@/lib/preferences";

export const metadata = { title: "Preferences" };

export default async function TripPreferencesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tripRes, prefsRes, aiSettingRes] = await Promise.all([
    getTripHeader(id),
    getTripPreferences(id),
    // Consent is only worth asking for when the feature can act on it.
    isAiSuggestionsEnabled() ? getTripAiSetting(id) : null,
  ]);

  if (!tripRes.success) {
    if (tripRes.error === "Trip not found.") notFound();
    return <LoadError message={tripRes.error} />;
  }
  if (!prefsRes.success) return <LoadError message={prefsRes.error} />;

  const trip = tripRes.data;
  const members = prefsRes.data;
  const session = await auth();
  const currentUserId = session?.user?.id ?? null;

  /*
   * Aggregation runs on the server: no member data or math ships to the client.
   * Consensus is computed from *effective* profiles — a member who said this
   * trip is different should count as what they said here, not as their usual,
   * and a member who only answered the trip deck (the normal state after
   * joining by invite link) still counts as what they said for this trip.
   */
  const effective = members
    .map((m) => resolveEffectiveProfile(m.profile, m.trip))
    .filter((p) => p !== null);
  const group = aggregateGroupProfile(effective);
  const groupTrip = aggregateTripPreferences(
    members.map((m) => m.trip).filter((t) => t !== null),
  );
  const tripConflicts = findTripConflicts(
    members.map((m) => m.trip).filter((t) => t !== null),
  );
  const conflicts = [...findPreferenceConflicts(effective), ...tripConflicts].sort(
    (a, b) =>
      b.severity - a.severity ||
      a.kind.localeCompare(b.kind) ||
      (a.tag ?? "").localeCompare(b.tag ?? ""),
  );

  const names = new Map(
    members.map((m) => [m.userId, m.name ?? "Member"] as const),
  );
  const mine = members.find((m) => m.userId === currentUserId);
  const nameOf = (userId: string) =>
    userId === currentUserId ? "You" : (names.get(userId) ?? "Member");
  const destinationUndecided = trip.destination === null;
  const people = (mine ? [mine, ...members.filter((m) => m !== mine)] : members).map((member) => ({
    id: member.userId,
    name: nameOf(member.userId),
    image: member.image,
    avatarName: member.name,
    member,
    answers: readAnswers(member, destinationUndecided),
  }));
  const answered = people.flatMap(({ answers, member: _, ...person }) =>
    answers ? { ...person, answers } : [],
  );
  const notes = [
    ...group.dietary,
    ...group.accessibility,
    ...groupTrip.dealBreakers.map((n) => ({ ...n, note: `Dealbreaker: ${n.note}` })),
  ];
  const needs = people
    .map(({ id, name }) => ({
      userId: id,
      name,
      notes: [...new Set(notes.filter((n) => n.userId === id).map((n) => n.note))],
    }))
    .filter((person) => person.notes.length > 0);

  return (
    <TripShell trip={trip} activeTab="preferences">
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-bold text-2xl">Preferences</h2>
          {/* Everything the viewer can change about themselves here: this
              trip's answers, the profile they're inherited from, and the way
              back to inheriting them again. */}
          <div className="flex flex-wrap items-center gap-1">
            {mine?.trip && currentUserId && (
              <ResetTripPreferencesButton
                tripId={trip.id}
                userId={currentUserId}
              />
            )}
            <Link
              href={`/onboarding?next=/trips/${trip.id}/preferences`}
              className="rounded-full px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-ink"
            >
              Travel profile
            </Link>
            <Link
              href={`/trips/${trip.id}/preferences/onboarding`}
              className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-page transition-colors hover:bg-ink-soft"
            >
              {mine?.trip ? "Edit my answers" : "Answer for this trip"}
            </Link>
          </div>
        </div>

        <PeopleView
          people={people.map(({ answers, member, ...person }) => ({
            ...person,
            answers: answers ? (
              <PersonAnswers answers={answers} />
            ) : (
              <p className="text-stone-600">{noAnswersText(member, member === mine)}</p>
            ),
          }))}
          everyone={
            // One panel on wide screens, so boxes of different heights still
            // line up. With nobody else on the trip it would only repeat the
            // table below it.
            <div
              className={`grid grid-cols-1 items-start gap-4 md:mb-8 md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] md:gap-x-10 md:gap-y-6 lg:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] lg:gap-x-8 md:rounded-2xl md:bg-stone-100 md:p-6 md:*:p-0 ${
                members.length === 1 && !destinationUndecided ? "md:hidden" : ""
              }`}
            >
              <NeedsList needs={needs} />
              <ConflictList conflicts={conflicts} names={names} youId={currentUserId} />
              <GroupConsensusPanel
                group={group}
                groupTrip={groupTrip}
                tripConflicts={tripConflicts}
                memberCount={members.length}
                destinationUndecided={destinationUndecided}
                setDestinationFor={
                  canEditTripDetails(trip.role)
                    ? { tripId: trip.id, title: trip.title }
                    : null
                }
              />
            </div>
          }
          table={
            <>
              {answered.length > 0 && <AnswersTable people={answered} />}
              {people.map(
                ({ id, member, answers }) =>
                  !answers && (
                    <p key={id} className="mt-4 text-stone-600">
                      {noAnswersText(member, member === mine)}
                    </p>
                  ),
              )}
            </>
          }
          settings={
            aiSettingRes?.success && (
              <AiSettingsPanel tripId={trip.id} setting={aiSettingRes.data} />
            )
          }
        />
      </section>
    </TripShell>
  );
}
