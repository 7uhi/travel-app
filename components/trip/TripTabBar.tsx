"use client";

import { useId, useRef } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

import { SectionList } from "@/components/trip/SectionList";
import { TRIP_SECTIONS } from "@/components/trip/sections";
import type { TripTab } from "@/lib/trip-header";

const IN_MORE: TripTab[] = ["packing", "preferences"];

const itemClass =
  "flex w-full flex-col items-center gap-1 rounded-xl py-1.5 text-xs font-medium text-stone-600 aria-[current=page]:font-bold aria-[current=page]:text-ink";

/**
 * The phone's section switcher, fixed to the bottom of the screen. What
 * doesn't fit is behind "More", a native popover: the browser closes it on a
 * tap outside or Escape and gives focus back.
 */
export function TripTabBar({
  tripId,
  activeTab,
  status,
}: {
  tripId: string;
  activeTab: TripTab;
  status: Record<TripTab, string> | null;
}) {
  const moreId = useId();
  const more = useRef<HTMLDivElement>(null);
  const inMore = IN_MORE.includes(activeTab);

  return (
    <nav
      aria-label="Trip sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {TRIP_SECTIONS.filter(({ tab }) => !IN_MORE.includes(tab)).map(
          ({ tab, name, path, icon: Icon }) => (
            <li key={tab} className="min-w-0 flex-1">
              <Link
                href={`/trips/${tripId}${path}`}
                aria-current={activeTab === tab ? "page" : undefined}
                className={itemClass}
              >
                <Icon size={23} aria-hidden />
                {name}
              </Link>
            </li>
          ),
        )}
        <li className="min-w-0 flex-1">
          <button
            type="button"
            popoverTarget={moreId}
            className={`${itemClass} ${inMore ? "font-bold text-ink" : ""}`}
          >
            <MoreHorizontal size={23} aria-hidden />
            More
          </button>
          <div
            ref={more}
            id={moreId}
            popover="auto"
            onClick={() => more.current?.hidePopover()}
            className="inset-auto bottom-[4.75rem] right-3 m-0 w-64 rounded-3xl border border-stone-200 bg-white p-2 text-ink shadow-xl"
          >
            <SectionList tripId={tripId} activeTab={activeTab} status={status} only={IN_MORE} />
          </div>
        </li>
      </ul>
    </nav>
  );
}
