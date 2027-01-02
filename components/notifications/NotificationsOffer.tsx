"use client";

import { useState } from "react";

import { useNotifications } from "@/components/notifications/useNotifications";
import { FormError, secondaryButtonClass } from "@/components/ui/form";

const DISMISSED = "notifications-offer-dismissed";

/** Offers notifications next to the polls, until someone answers. They're also on the account page. */
export function NotificationsOffer({ publicKey }: { publicKey: string }) {
  const { support, on, pending, error, change } = useNotifications(publicKey);
  const [dismissed, setDismissed] = useState(false);
  // Until `support` is known this is the server's page, which has no storage.
  if (support !== "ready" || on || dismissed || isDismissed()) return null;

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      // Storage is blocked, so it's back on the next visit.
    }
  }

  return (
    <div className="mt-4 rounded-2xl bg-stone-100 px-5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="mr-auto">Get notified about new polls and comments?</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => change(true)}
          className="-ml-3 min-h-11 rounded-full px-3 sm:ml-0 font-semibold text-brand hover:underline disabled:opacity-60"
        >
          Turn on
        </button>
        <button type="button" onClick={dismiss} className={`${secondaryButtonClass} min-h-11`}>
          Not now
        </button>
      </div>
      <FormError message={error} className="mt-2" />
    </div>
  );
}

function isDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED) !== null;
  } catch {
    return false;
  }
}
