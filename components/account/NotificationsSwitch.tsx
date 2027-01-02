"use client";

import { useState } from "react";

import { useNotifications } from "@/components/notifications/useNotifications";
import { FormError } from "@/components/ui/form";

const WHY_NOT = {
  install:
    "On an iPhone or iPad, add Roam to your Home Screen first: tap Share, then Add to Home Screen. Open Roam from there and come back to this page.",
  blocked:
    "Notifications are blocked for Roam. Allow them in your browser or phone settings, then reload this page.",
  none: "This browser can't show notifications.",
};

/** The account page's setting for notifications on this device; it saves as soon as it's changed. */
export function NotificationsSwitch({ publicKey }: { publicKey: string }) {
  const { support, on = false, pending, error, change } = useNotifications(publicKey);
  /** What they just picked, shown while it's being saved. */
  const [picked, setPicked] = useState(false);
  return (
    <section className="mt-8 rounded-2xl bg-stone-100 p-6">
      <h2 className="text-lg font-semibold">Notifications</h2>
      {support === undefined || support === "ready" ? (
        <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={pending ? picked : on}
            disabled={support === undefined || pending}
            onChange={(event) => {
              setPicked(event.target.checked);
              change(event.target.checked);
            }}
            className="mt-0.5 size-4 shrink-0 accent-brand"
          />
          <span>
            <span className="font-medium">Notify me on this device</span>
            <span className="mt-0.5 block text-stone-600">
              New polls and comments, poll results, picked dates, reminders to
              answer, and a note before a trip starts.
            </span>
          </span>
        </label>
      ) : (
        <p className="mt-2 text-sm text-stone-600">{WHY_NOT[support]}</p>
      )}
      <FormError message={error} className="mt-3" />
    </section>
  );
}
