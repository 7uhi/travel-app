import type { Metadata } from "next";

import { prisma } from "@/lib/prisma";
import { currentUserId } from "@/lib/session";

/**
 * Names the browser tab after the trip: "Lisbon — Roam" on the itinerary and
 * "Expenses · Lisbon — Roam" on the other tabs. Someone who isn't a member
 * gets the default title, the same as for a trip that doesn't exist.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const userId = await currentUserId();
  if (!userId) return {};
  // A title isn't worth an error page: the page itself reports a failed load.
  const trip = await prisma.trip
    .findFirst({
      where: { id, members: { some: { userId } } },
      select: { title: true },
    })
    .catch(() => null);
  if (!trip) return {};
  return {
    title: {
      absolute: `${trip.title} — Roam`,
      template: `%s · ${trip.title} — Roam`,
    },
  };
}

export default function TripLayout({ children }: { children: React.ReactNode }) {
  return children;
}
