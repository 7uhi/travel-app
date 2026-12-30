"use client";

import { useSyncExternalStore } from "react";

const noChanges = () => () => {};

/**
 * A moment in the reader's own timezone, which only their browser knows: the
 * server renders the UTC day and the browser replaces it once it takes over.
 */
export function LocalTime({ iso }: { iso: string }) {
  const inBrowser = useSyncExternalStore(noChanges, () => true, () => false);
  const text = new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(inBrowser
      ? { hour: "numeric", minute: "2-digit" }
      : { timeZone: "UTC" }),
  }).format(new Date(iso));
  return <time dateTime={iso}>{text}</time>;
}
