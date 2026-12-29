"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  setMyAiAgreement,
  type TripAiSettingView,
} from "@/actions/ai-settings";
import { FormError, secondaryButtonClass } from "@/components/ui/form";

/**
 * One member's choice on a trip whose owner turned AI suggestions on: agree to
 * include their own answers (and confirm they're 18 or over), or take that
 * back. Until they agree, their answers are left out and they can't ask for
 * suggestions. Changing what this says may need a new AI_CONSENT_VERSION.
 */
export function AiAgreement({
  tripId,
  setting,
}: {
  tripId: string;
  setting: Pick<TripAiSettingView, "youAgreed" | "enabledByName">;
}) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(agree: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setMyAiAgreement(tripId, agree, confirmed);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setConfirmed(false);
      router.refresh();
    });
  }

  if (setting.youAgreed) {
    return (
      <div className="mt-3 text-sm text-stone-600">
        <p>You agreed to include your answers in AI suggestions for this trip.</p>
        <FormError message={error} className="mt-3" />
        <button
          type="button"
          onClick={() => choose(false)}
          disabled={pending}
          className={`${secondaryButtonClass} -ml-4 mt-1`}
        >
          {pending ? "Saving…" : "Leave my answers out"}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-3 text-sm text-stone-600">
      <p>
        {setting.enabledByName ?? "The trip owner"} turned on activity ideas
        written by Claude, an AI model that runs on Amazon Web Services (AWS).
        Trip details, such as the destination and the titles of ideas, are sent
        to AWS when someone asks for ideas.
      </p>
      <p>
        <strong className="font-semibold text-ink">
          Your own answers are left out unless you agree.
        </strong>{" "}
        If you do, your travel profile and your answers for this trip are
        combined with everyone else&apos;s, without names. Must-dos and
        dealbreakers are sent as you typed them, so leave out names and health
        details. Dietary and accessibility notes are never sent.
      </p>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="mt-0.5"
        />
        I&apos;m 18 or over, and my answers can be included.
      </label>
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => choose(true)}
          disabled={pending || !confirmed}
          className="rounded-full bg-pine px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-pine-dark disabled:opacity-50"
        >
          {pending ? "Saving…" : "Agree and use AI suggestions"}
        </button>
        <Link
          href="/privacy#ai-suggestions"
          className="text-sm text-pine underline-offset-2 hover:underline"
        >
          Read the privacy policy
        </Link>
      </div>
    </div>
  );
}
