import Link from "next/link";

import { primaryButtonClass } from "@/components/ui/form";
import { PROFILE_QUESTIONS } from "@/lib/preference-questions";
import {
  prefillAnswers,
  shortLabelFor,
  summarizeAnswer,
} from "@/lib/preference-summary";
import type { TravelProfileSummary } from "@/types";

/** Where the profile is edited, coming back to /profile after saving. */
export const EDIT_PROFILE_PATH = "/onboarding?next=/profile";

/**
 * The account-level travel profile, read back on /profile. Every answer links
 * to its own question. With no answers yet (null), an invitation to start.
 */
export function TravelProfileCard({ profile }: { profile: TravelProfileSummary | null }) {
  if (profile === null) {
    return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-soft p-5">
        <div>
          <p className="font-display text-xl font-bold">
            Set up your travel profile
          </p>
          <p className="mt-0.5 text-sm text-stone-700">
            A few quick questions. Your answers carry over to every trip you
            join.
          </p>
        </div>
        <Link href={EDIT_PROFILE_PATH} className={primaryButtonClass}>
          Answer a few questions
        </Link>
      </div>
    );
  }

  const answers = prefillAnswers("profile", PROFILE_QUESTIONS, profile, null);

  return (
    <div className="mt-6 rounded-2xl bg-stone-100 p-5">
      <ul className="sm:columns-2 sm:gap-x-10">
        {PROFILE_QUESTIONS.map((question) => {
          const summary = summarizeAnswer(question, answers[question.id]);
          return (
            <li key={question.id} className="break-inside-avoid">
              <Link
                href={`${EDIT_PROFILE_PATH}&q=${encodeURIComponent(question.id)}`}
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
    </div>
  );
}
