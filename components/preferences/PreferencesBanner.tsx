"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

/**
 * Nudges a member who hasn't answered the preference deck yet. Covers the
 * cases the post-invite redirect can't: trip creators (who never accept an
 * invite), members who skipped, and anyone who joined before the feature
 * existed.
 *
 * Dismissal lives in localStorage rather than the database — it's a nudge, not
 * state worth a column — which makes it per-device by design.
 */
export function PreferencesBanner({
  tripId,
  kind,
}: {
  tripId: string;
  /** Which deck is still missing — decides the copy and where it links. */
  kind: "profile" | "trip";
}) {
  // Hidden until mount decides: localStorage can't be read during render
  // (the server has none, and doing so guarantees a hydration mismatch).
  const [dismissed, setDismissed] = useState(true);
  const key = `roam.prefs-nudge-dismissed.${kind}.${tripId}`;

  useEffect(() => {
    setDismissed(localStorage.getItem(key) === "1");
  }, [key]);

  if (dismissed) return null;

  return (
    <div className="mb-5 flex items-start gap-3 rounded-2xl bg-brand-soft p-4 sm:p-5 md:items-center md:py-3.5">
      <div className="min-w-0 flex-1 md:flex md:items-center md:justify-between md:gap-6">
        <div>
          <p className="font-display text-lg font-bold leading-snug sm:text-xl">
            {kind === "profile"
              ? "Set up your travel profile"
              : "Add your preferences for this trip"}
          </p>
          <p className="mt-0.5 hidden text-sm text-stone-700 sm:block">
            {kind === "profile"
              ? "A few quick questions. Your answers carry over to every trip you join."
              : "Share your budget, interests and dealbreakers so the plan works for everyone."}
          </p>
        </div>
        <Link
          href={
            kind === "profile"
              ? `/onboarding?next=/trips/${tripId}`
              : `/trips/${tripId}/preferences/onboarding`
          }
          className="mt-2.5 inline-block shrink-0 rounded-full md:mt-0 bg-ink px-5 py-2 text-sm font-semibold text-page transition-colors hover:bg-ink-soft"
        >
          Answer a few questions
        </Link>
      </div>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(key, "1");
          setDismissed(true);
        }}
        aria-label="Dismiss"
        className="shrink-0 rounded-full p-1.5 text-stone-600 transition-colors hover:bg-card/60 hover:text-ink"
      >
        <X size={16} />
      </button>
    </div>
  );
}
