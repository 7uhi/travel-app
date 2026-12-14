import Link from "next/link";
import { ChevronRight, Pencil, Plus, Sparkles } from "lucide-react";

import {
  BUDGET_LABELS,
  LODGING_LABELS,
  PACE_LABELS,
  PROFILE_QUESTIONS,
  RHYTHM_LABELS,
  type PreferenceQuestion,
} from "@/lib/preference-questions";
import {
  isBlankProfile,
  prefillAnswers,
  shortLabelFor,
  summarizeAnswer,
} from "@/lib/preference-summary";
import type { TravelProfileSummary } from "@/types";

/** Read-back labels for the one-tap profile fields; each names its own field. */
const SCALAR_LABELS: Record<string, Record<string, string>> = {
  pace: PACE_LABELS,
  budgetTier: BUDGET_LABELS,
  dayRhythm: RHYTHM_LABELS,
  lodgingStyle: LODGING_LABELS,
};

/** Notes that every member of every trip this user is on can read. */
const SHARED_FIELDS = new Set(["dietaryNotes", "accessibilityNotes"]);

/**
 * The account-level travel profile, read back on /trips and /account with a
 * way in to change it. Without this the profile deck is only ever reachable
 * from the one-time redirect after sign-up and the trip banner, both of which
 * go away once answered — leaving durable answers no one could revise.
 *
 * Every answer is its own link straight to that one question, so changing a
 * single answer is tap, pick, save — not a walk through the whole deck.
 * "Review all" opens the deck on its review list.
 */
export function TravelProfileCard({
  profile,
  returnTo = "/trips",
  className = "mt-8",
}: {
  profile: TravelProfileSummary | null;
  /** Where the deck returns after saving: the page this card is on. */
  returnTo?: string;
  className?: string;
}) {
  const deckHref = `/onboarding?next=${encodeURIComponent(returnTo)}`;
  const editHref = (question: PreferenceQuestion) =>
    `${deckHref}&q=${encodeURIComponent(question.id)}`;

  // A saved profile with nothing in it (every question skipped) has nothing
  // to read back; it gets the same invitation as no profile at all.
  if (profile === null || isBlankProfile(profile)) {
    return (
      <div
        className={`${className} flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-pine/20 bg-pine-soft px-5 py-4`}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0 text-pine">
            <Sparkles size={16} aria-hidden />
          </span>
          <div>
            <p className="text-sm font-medium text-ink">
              Set up your travel profile
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
              A few quick questions. Your answers carry over to every trip you
              join.
            </p>
          </div>
        </div>
        <Link
          href={deckHref}
          className="rounded-full bg-pine px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-pine-dark"
        >
          Answer a few questions
        </Link>
      </div>
    );
  }

  const answers = prefillAnswers("profile", PROFILE_QUESTIONS, profile, null);
  // One-tap enum answers read best as a row of chips; lists and notes as rows.
  const chips = PROFILE_QUESTIONS.filter(
    (q) => q.target.kind === "profileField" && q.target.field in SCALAR_LABELS,
  );
  const rows = PROFILE_QUESTIONS.filter((q) => !chips.includes(q));

  return (
    <section
      aria-labelledby="travel-profile-heading"
      className={`${className} rounded-2xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="travel-profile-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500"
        >
          Your travel profile
        </h2>
        <Link
          href={deckHref}
          className="rounded-full border border-stone-200 px-3.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:border-pine/40 hover:text-pine"
        >
          Review all
        </Link>
      </div>

      <ul className="mt-3 flex flex-wrap gap-1.5">
        {chips.map((question) => {
          const field =
            question.target.kind === "profileField" ? question.target.field : "";
          const value = answers[question.id];
          const text =
            typeof value === "string" ? SCALAR_LABELS[field]?.[value] : undefined;
          return (
            <li key={question.id}>
              {text ? (
                <Link
                  href={editHref(question)}
                  className="group inline-flex min-h-8 items-center gap-1.5 rounded-full bg-pine-soft px-3 text-xs font-medium text-pine-dark transition-colors hover:bg-pine/15"
                >
                  {text}
                  <Pencil
                    size={11}
                    aria-hidden
                    className="opacity-50 group-hover:opacity-100"
                  />
                  <span className="sr-only">, change</span>
                </Link>
              ) : (
                <Link
                  href={editHref(question)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed border-stone-300 px-3 text-xs font-medium text-stone-500 transition-colors hover:border-pine/40 hover:text-pine"
                >
                  <Plus size={12} aria-hidden />
                  Add {shortLabelFor(question).toLowerCase()}
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
        {rows.map((question) => {
          const summary = summarizeAnswer(question, answers[question.id]);
          const shared =
            question.target.kind === "profileField" &&
            SHARED_FIELDS.has(question.target.field);
          return (
            <li key={question.id}>
              <Link
                href={editHref(question)}
                className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-stone-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-stone-500">
                    {shortLabelFor(question)}
                    {shared && summary && " (visible to everyone on your trips)"}
                  </span>
                  <span
                    className={`mt-0.5 block text-sm ${
                      summary ? "text-ink" : "text-stone-500"
                    }`}
                  >
                    {summary ?? "Not answered yet"}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium text-stone-500 group-hover:text-pine">
                  {summary ? (
                    <ChevronRight size={16} aria-hidden />
                  ) : (
                    "Add"
                  )}
                  {summary && <span className="sr-only">Change</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-xs leading-relaxed text-stone-500">
        Every trip starts from these. To change them for one trip, use that
        trip&apos;s Preferences tab.
      </p>
    </section>
  );
}
