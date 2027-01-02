"use client";

import { useEffect } from "react";

import { forgetNotifications } from "@/lib/push/device";
import { forgetTrips, keepOnlyTrips, saveTrip } from "@/lib/saved-trips";
import { registerWorker } from "@/lib/worker";

/*
 * These keep the trips on the device up to date (lib/saved-trips.ts). They
 * render nothing, and a failure only means there's no new copy: a dropped
 * connection, or a browser that doesn't let sites store anything.
 */
const ignore = () => {};

/** Sets up public/sw.js, which takes over when a page can't load and shows notifications. */
export function OfflineSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    registerWorker().catch(ignore);
  }, []);
  return null;
}

export function SaveTrip({
  tripId,
  renderedAt,
}: {
  tripId: string;
  /** Changes whenever the server sends the page again, such as after an edit. */
  renderedAt: number;
}) {
  useEffect(() => {
    const controller = new AbortController();
    // After the page itself, and once for someone who's quickly switching pages.
    const timer = window.setTimeout(() => {
      saveTrip(tripId, controller.signal).catch(ignore);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, renderedAt]);
  return null;
}

/** On the list of trips, which knows which ones are still there. */
export function KeepOnlyTrips({ tripIds }: { tripIds: string[] }) {
  const ids = tripIds.join();
  useEffect(() => {
    keepOnlyTrips(ids.split(",")).catch(ignore);
  }, [ids]);
  return null;
}

/**
 * On the pages signed-out people see, which is where signing out leads: the
 * device keeps no trips and gets no more notifications.
 */
export function ForgetPerson() {
  useEffect(() => {
    forgetTrips().catch(ignore);
    forgetNotifications().catch(ignore);
  }, []);
  return null;
}
