"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";

import { removePollGuest, sharePoll, stopSharingPoll } from "@/actions/polls";
import { Dialog } from "@/components/ui/Dialog";
import { FormError, inputClass, primaryButtonClass } from "@/components/ui/form";
import type { ActionResult } from "@/lib/action-result";
import type { TripPoll } from "@/types";

/** The poll's link for people without an account, and the guests who used it. */
export function SharePollDialog({ poll, onClose }: { poll: TripPoll; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  // The dialog only opens after a click, so there's always a browser here.
  const url = poll.sharePath && `${window.location.origin}${poll.sharePath}`;

  function run(action: () => Promise<ActionResult<unknown>>) {
    startTransition(async () => {
      const result = await action();
      setError(result.success ? null : result.error);
      setCopied(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open
      onClose={() => {
        if (!pending) onClose();
      }}
      title="Share this poll"
      description="Anyone with the link can vote without an account. They see only this poll, not your trip."
    >
      <div className="space-y-5">
        {url ? (
          <div>
            <div className="flex gap-2">
              <input
                readOnly
                value={url}
                aria-label="Poll link"
                onFocus={(event) => event.target.select()}
                className={inputClass}
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                  } catch {
                    setError("Couldn't copy the link. Select it and copy it yourself.");
                  }
                }}
                className={`flex shrink-0 items-center gap-1.5 ${primaryButtonClass}`}
              >
                {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => stopSharingPoll(poll.id))}
              className="mt-2 py-1 text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-60"
            >
              Turn off link
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => sharePoll(poll.id))}
            className={primaryButtonClass}
          >
            {pending ? "One moment…" : "Create link"}
          </button>
        )}

        <FormError message={error} />

        {poll.guests.length > 0 && (
          <section>
            <h3 className="text-sm font-medium">Guests who voted</h3>
            <ul className="mt-1 divide-y divide-stone-100">
              {poll.guests.map((guest) => (
                <li key={guest.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{guest.name}</span>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`Remove ${guest.name}'s vote`}
                    onClick={() => run(() => removePollGuest(poll.id, guest.id))}
                    className="shrink-0 rounded-full px-2 py-1 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-ink disabled:opacity-60"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Dialog>
  );
}
