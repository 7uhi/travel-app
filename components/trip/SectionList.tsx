import Link from "next/link";

import { TRIP_SECTIONS } from "@/components/trip/sections";
import type { TripTab } from "@/lib/trip-header";

/** Links to the trip's sections, each with a line on where it stands. */
export function SectionList({
  tripId,
  activeTab,
  status,
  only,
}: {
  tripId: string;
  activeTab: TripTab;
  status: Record<TripTab, string> | null;
  /** Limits the list; every section by default. */
  only?: TripTab[];
}) {
  return (
    <ul className="space-y-1">
      {TRIP_SECTIONS.filter(({ tab }) => !only || only.includes(tab)).map(
        ({ tab, name, path, icon: Icon }) => (
          <li key={tab}>
            <Link
              href={`/trips/${tripId}${path}`}
              aria-current={activeTab === tab ? "page" : undefined}
              className="flex min-h-14 items-center gap-3.5 rounded-2xl px-3.5 py-2 transition-colors hover:bg-stone-100 aria-[current=page]:bg-stone-100"
            >
              <Icon size={21} aria-hidden className="shrink-0" />
              <span className="min-w-0">
                <span className="block font-semibold leading-5">{name}</span>
                {status && (
                  <span className="block text-sm leading-5 text-stone-600">{status[tab]}</span>
                )}
              </span>
            </Link>
          </li>
        ),
      )}
    </ul>
  );
}
