"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

import {
  setTripAiSuggestions,
  type TripAiSettingView,
} from "@/actions/ai-settings";
import { AiAgreement } from "@/components/ideas/AiAgreement";
import { FormError, secondaryButtonClass } from "@/components/ui/form";

/**
 * Per-trip AI suggestion control. Turning it on is the owner's consent: the
 * text below states what is sent and to whom, and the owner confirms it along
 * with their age and their own answers. Every other member then decides about
 * their own answers in <AiAgreement />. Changing what this says may need a new
 * AI_CONSENT_VERSION.
 */
export function AiSettingsPanel({
  tripId,
  setting,
}: {
  tripId: string;
  setting: TripAiSettingView;
}) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function apply(enabled: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setTripAiSuggestions(tripId, enabled, confirmed);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setConfirmed(false);
      router.refresh();
    });
  }

  return (
    <section
      aria-label="AI suggestion settings"
      className="rounded-2xl border border-stone-200 bg-white p-5"
    >
      <h3 className="flex items-center gap-2 font-display text-xl">
        <Sparkles size={16} aria-hidden />
        AI suggestions
      </h3>
      <p className="mt-1 text-xs text-stone-500">
        {setting.suggestionsEnabled
          ? `Turned on${setting.enabledByName ? ` by ${setting.enabledByName}` : ""}.`
          : "Turned off for this trip."}{" "}
        Activity ideas are written by Claude, an AI model made by Anthropic that
        runs on Amazon Web Services (AWS).
      </p>
      {setting.needsNewConsent && setting.canManage && (
        <p className="mt-3 text-sm text-stone-600">
          You turned this on before we named the company involved. Please read
          this and turn it on again if you still want it.
        </p>
      )}

      <div className="mt-3 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">
        <p className="font-medium text-ink">
          Sent to AWS when someone asks for ideas
        </p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>Destination, dates, budget and currency</li>
          <li>Titles of ideas and planned activities, and vote counts</li>
          <li>
            A summary, without names, of the answers of members who agreed. It
            includes their must-dos and dealbreakers as they typed them.
          </li>
        </ul>
        <p className="mt-3 font-medium text-ink">Never sent</p>
        <p className="mt-1">
          Dietary or accessibility notes, email addresses, invite links,
          expenses, packing lists, or who voted for what.
        </p>
        <p className="mt-3">
          AWS doesn&apos;t share this with Anthropic or use it to train AI
          models.{" "}
          <Link
            href="/privacy#ai-suggestions"
            className="text-pine underline-offset-2 hover:underline"
          >
            Read the privacy policy
          </Link>
        </p>
      </div>

      {error && (
        <div className="mt-3">
          <FormError message={error} />
        </div>
      )}

      {setting.canManage &&
        (setting.suggestionsEnabled ? (
          <button
            type="button"
            onClick={() => apply(false)}
            disabled={pending}
            className={`${secondaryButtonClass} mt-4`}
          >
            {pending ? "Saving…" : "Turn off for this trip"}
          </button>
        ) : (
          <div className="mt-4">
            <label className="flex items-start gap-2 text-sm text-stone-600">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5"
              />
              I&apos;m 18 or over. I agree to send these details for this trip
              and to include my own answers.
            </label>
            <button
              type="button"
              onClick={() => apply(true)}
              disabled={pending || !confirmed}
              className="mt-3 rounded-full bg-pine px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-pine-dark disabled:opacity-50"
            >
              {pending ? "Saving…" : "Turn on for this trip"}
            </button>
          </div>
        ))}
      {!setting.canManage && (
        <p className="mt-3 text-xs text-stone-500">
          Only the trip owner can turn this on or off.
        </p>
      )}
      {(setting.suggestionsEnabled || setting.youAgreed) && (
        <div className="mt-4 border-t border-stone-200 pt-1">
          <AiAgreement tripId={tripId} setting={setting} />
        </div>
      )}
    </section>
  );
}
