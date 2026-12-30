import type { Metadata } from "next";

import { OfflineTrips } from "@/components/offline/OfflineTrips";

export const metadata: Metadata = { title: "Offline", robots: { index: false } };

/**
 * What public/sw.js shows in place of any page that can't load. It's saved on
 * the device ahead of time, so it has to stay static.
 */
export default function OfflinePage() {
  return <OfflineTrips />;
}
