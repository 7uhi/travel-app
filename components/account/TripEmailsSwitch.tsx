"use client";

import { useState, useTransition } from "react";

import { setTripEmails } from "@/actions/account";
import { FormError } from "@/components/ui/form";

/** The account page's setting for trip emails; it saves as soon as it's changed. */
export function TripEmailsSwitch({ on: initial }: { on: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    setOn(next);
    setError(null);
    startTransition(async () => {
      const result = await setTripEmails(next);
      if (result.success) return;
      setOn(!next);
      setError(result.error);
    });
  }

  return (
    <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-6">
      <h2 className="text-lg font-semibold">Trip emails</h2>
      <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(event) => change(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-pine"
        />
        <span>
          <span className="font-medium">Email me about my trips</span>
          <span className="mt-0.5 block text-stone-600">
            Reminders to answer, news when dates or a destination are picked, and
            a note before a trip starts. One email a day at most.
          </span>
        </span>
      </label>
      <FormError message={error} className="mt-3" />
    </section>
  );
}
