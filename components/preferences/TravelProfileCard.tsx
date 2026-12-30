import Link from "next/link";

import { primaryButtonClass } from "@/components/ui/form";
import { PROFILE_QUESTIONS } from "@/lib/preference-questions";
import {
  isBlankProfile,
  prefillAnswers,
  shortLabelFor,
  summarizeAnswer,
} from "@/lib/preference-summary";
import type { TravelProfileSummary } from "@/types";

/**
 * The account-level travel profile, read back on /trips and /account. Every
 * answer links to its own question on the profile page.
 */
export function TravelProfileCard({
  profile,
  returnTo = "/trips",
  className = "mt-8",
}: {
  profile: TravelProfileSummary | null;
  /** Where the profile page returns after saving: the page this card is on. */
  returnTo?: string;
  className?: string;
}) {
  const profileHref = `/onboarding?next=${encodeURIComponent(returnTo)}`;

  // A saved profile with nothing in it has nothing to read back; it gets the
  // same invitation as no profile at all.
  if (profile === null || isBlankProfile(profile)) {
    return (
      <div
        className={`${className} flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-soft p-5`}
      >
        <div>
          <p className="font-display text-xl font-bold">
            Set up your travel profile
          </p>
          <p className="mt-0.5 text-sm text-stone-700">
            A few quick questions. Your answers carry over to every trip you
            join.
          </p>
        </div>
        <Link href={profileHref} className={primaryButtonClass}>
          Answer a few questions
        </Link>
      </div>
    );
  }

  const answers = prefillAnswers("profile", PROFILE_QUESTIONS, profile, null);

  return (
    <section
      aria-labelledby="travel-profile-heading"
      className={`${className} rounded-2xl bg-stone-100 p-5`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="travel-profile-heading"
          className="font-display text-xl font-bold"
        >
          Your travel profile
        </h2>
        <Link
          href={profileHref}
          className="rounded-full bg-white px-4 py-2 text-sm font-semibold transition-colors hover:bg-stone-200"
        >
          Edit
        </Link>
      </div>

      <ul className="mt-2 sm:columns-2 sm:gap-x-10">
        {PROFILE_QUESTIONS.map((question) => {
          const summary = summarizeAnswer(question, answers[question.id]);
          return (
            <li key={question.id} className="break-inside-avoid">
              <Link
                href={`${profileHref}&q=${encodeURIComponent(question.id)}`}
                className="group flex min-h-11 items-baseline justify-between gap-4 border-b border-stone-200 py-2.5 text-sm"
              >
                <span className="shrink-0 text-stone-600">
                  {shortLabelFor(question)}
                </span>
                <span
                  className={`min-w-0 text-right group-hover:underline ${
                    summary ? "font-semibold" : "text-stone-600"
                  }`}
                >
                  {summary ?? "Add"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-sm text-stone-600">
        Every trip starts from these. To change them for one trip, use that
        trip&apos;s Preferences tab.
      </p>
    </section>
  );
}
