import { Heart, X } from "lucide-react";

import {
  CLIMATE_LABELS,
  INTEREST_LABELS,
  PROFILE_QUESTIONS,
  REGION_LABELS,
} from "@/lib/preference-questions";
import {
  isBlankProfile,
  prefillAnswers,
  shortLabelFor,
  summarizeAnswer,
} from "@/lib/preference-summary";
import { resolveEffectiveProfile } from "@/lib/preferences";
import type { MemberPreferences } from "@/types";

/**
 * One member's answers as they apply on this trip, read only. The needs come
 * from their travel profile and everyone on the trip sees them.
 */
export function PersonAnswers({
  member,
  isYou,
  destinationUndecided,
}: {
  member: MemberPreferences;
  isYou: boolean;
  destinationUndecided: boolean;
}) {
  const { trip } = member;
  const profile = resolveEffectiveProfile(member.profile, trip);
  const forThisTrip = [
    { label: "Doesn't want to miss", text: trip?.mustDo },
    { label: "Dealbreakers", text: trip?.dealBreakers },
    // Only asked, and only useful, until the trip has a destination.
    ...(destinationUndecided && trip
      ? [
          {
            label: "Where to go",
            text: trip.preferredRegion && REGION_LABELS[trip.preferredRegion],
          },
          { label: "Weather", text: trip.preferredClimate && CLIMATE_LABELS[trip.preferredClimate] },
          {
            label: "Longest journey",
            text: trip.maxTravelHours === null ? null : `${trip.maxTravelHours} hours`,
          },
        ]
      : []),
  ];

  if (!profile || (isBlankProfile(profile) && !forThisTrip.some(({ text }) => text))) {
    const name = isYou ? "You" : (member.name ?? "This person");
    return (
      <p className="text-stone-600">
        {/* A saved but empty profile still counts as answered elsewhere. */}
        {profile
          ? `${name} didn't add anything.`
          : `${name} ${isYou ? "haven't" : "hasn't"} answered yet.`}
      </p>
    );
  }

  const answers = prefillAnswers("profile", PROFILE_QUESTIONS, profile, null);
  const rows = PROFILE_QUESTIONS.filter(({ kind }) => kind === "single-select").flatMap((question) => {
    const value = summarizeAnswer(question, answers[question.id]);
    if (!value) return [];
    const { target } = question;
    const field = target.kind === "profileField" ? target.field : null;
    return {
      // The usual label speaks to the person themselves.
      label: field === "lodgingStyle" ? "Stays" : shortLabelFor(question),
      value,
      // Only means something against a usual to differ from.
      onlyHere:
        field === "budgetTier" &&
        Boolean(member.profile?.budgetTier && trip?.budgetComfort) &&
        member.profile?.budgetTier !== trip?.budgetComfort,
    };
  });
  const byWeight = [...profile.interests].sort((a, b) => b.weight - a.weight);
  const loves = byWeight.filter(({ weight }) => weight > 0);
  const skips = byWeight.filter(({ weight }) => weight < 0);

  return (
    <div className="space-y-6 md:space-y-5">
      {rows.length > 0 && (
        <dl>
          {rows.map(({ label, value, onlyHere }) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-4 border-b border-stone-200 py-2.5 md:text-[0.95rem]"
            >
              <dt className="text-stone-600">{label}</dt>
              <dd className="min-w-0 text-right font-semibold">
                {value}
                {onlyHere && (
                  <span className="block text-sm font-normal text-stone-600">Just this trip</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {loves.length > 0 && (
        <section>
          <h4 className="mb-2 font-bold text-leaf">Loves</h4>
          <ul className="flex flex-wrap gap-2">
            {loves.map(({ tag }) => (
              <li
                key={tag}
                className="flex min-h-9 items-center gap-1.5 rounded-full bg-leaf px-3.5 text-[0.95rem] font-semibold text-white"
              >
                <Heart size={15} aria-hidden className="fill-current" />
                {INTEREST_LABELS[tag]}
              </li>
            ))}
          </ul>
        </section>
      )}

      {skips.length > 0 && (
        <section>
          <h4 className="mb-2 font-bold">Would skip</h4>
          <ul className="flex flex-wrap gap-2">
            {skips.map(({ tag }) => (
              <li
                key={tag}
                className="flex min-h-9 items-center gap-1.5 rounded-full border-2 border-stone-200 px-3 text-[0.95rem] font-semibold text-stone-600"
              >
                <X size={15} aria-hidden />
                {INTEREST_LABELS[tag]}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Notes
        title="Needs"
        color="text-ember"
        notes={[
          { label: "Food", text: profile.dietaryNotes },
          { label: "Getting around", text: profile.accessibilityNotes },
        ]}
      />
      <Notes title="For this trip" color="text-magenta" notes={forThisTrip} />
    </div>
  );
}

function Notes({
  title,
  color,
  notes,
}: {
  title: string;
  color: string;
  notes: { label: string; text: string | null | undefined }[];
}) {
  const written = notes.filter(({ text }) => text);
  if (written.length === 0) return null;
  return (
    <section>
      <h4 className={`mb-1.5 font-bold ${color}`}>{title}</h4>
      <dl className="space-y-2.5">
        {written.map(({ label, text }) => (
          <div key={label}>
            <dt className="text-sm text-stone-600">{label}</dt>
            <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
