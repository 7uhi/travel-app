"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { nextCheckIn, TRIP_CHANGED } from "@/lib/live-updates";

/** How often to look whether the dialog holding up an update has closed. */
const HELD_MS = 1_000;
const TIMEOUT_MS = 10_000;
/** What a trip that's gone, or a session that ended, counts as. */
const GONE = "gone";

/**
 * Keeps an open trip page up to date with what others do: every few seconds,
 * and at once when someone comes back to it, it asks whether the trip changed
 * and has the server send the page again. What people have typed or opened
 * stays as it is. Nothing changes behind an open dialog, since that could take
 * away what the dialog is about.
 */
export function LiveUpdates({ tripId, version }: { tripId: string; version: string | null }) {
  const router = useRouter();
  /** What the page shows, once the server has sent it. */
  const shown = useRef(version);
  useEffect(() => {
    shown.current = version;
  }, [version]);

  useEffect(() => {
    const stop = new AbortController();
    let timer: number | undefined;
    let held: number | undefined;
    let checking = false;
    /** The answer on its way may be out of date by the time it's here. */
    let again = false;
    let lastActive = Date.now();
    /** The newest one announced, and the newest one asked the server for. */
    let announced: string | null = null;
    let requested: string | null = null;

    const waitThenCheck = (ms: number | null) => {
      window.clearTimeout(timer);
      timer = ms === null || document.hidden ? undefined : window.setTimeout(check, ms);
    };

    const refresh = (newest: string) => {
      window.clearTimeout(held);
      if (document.querySelector("dialog[open]")) {
        held = window.setTimeout(refresh, HELD_MS, newest);
      } else if (shown.current !== newest) {
        requested = newest;
        router.refresh();
      }
    };

    async function check() {
      window.clearTimeout(timer);
      timer = undefined;
      if (document.hidden) return;
      if (checking) {
        again = true;
        return;
      }
      checking = true;
      again = false;
      const before = shown.current;
      const current = await fetchVersion(tripId);
      checking = false;
      if (stop.signal.aborted) return;

      if (shown.current !== before) {
        // The page was sent again meanwhile, and this may be from before that.
        again = true;
      } else if (current && current !== before) {
        if (current !== announced) {
          announced = current;
          window.dispatchEvent(new Event(TRIP_CHANGED));
        }
        // Once per change, so a page that can't be sent isn't asked for forever.
        if (current !== requested) refresh(current);
      }
      waitThenCheck(again ? 0 : nextCheckIn(Date.now() - lastActive));
    }

    const back = () => {
      lastActive = Date.now();
      void check();
    };
    const active = () => {
      lastActive = Date.now();
      if (timer === undefined && !checking) void check();
    };
    const { signal } = stop;
    document.addEventListener("visibilitychange", back, { signal });
    window.addEventListener("focus", back, { signal });
    window.addEventListener("online", back, { signal });
    for (const type of ["pointerdown", "keydown", "scroll"]) {
      window.addEventListener(type, active, { signal, passive: true });
    }
    waitThenCheck(nextCheckIn(0));

    return () => {
      stop.abort();
      window.clearTimeout(timer);
      window.clearTimeout(held);
    };
  }, [tripId, router]);

  return null;
}

/** Null when there's no telling, such as without internet. */
async function fetchVersion(tripId: string): Promise<string | null> {
  try {
    const response = await fetch(`/api/trips/${tripId}/version`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401 || response.status === 404) return GONE;
    return response.ok ? (await response.json()).version : null;
  } catch {
    return null;
  }
}
