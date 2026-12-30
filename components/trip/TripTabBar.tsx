"use client";

import { useId, useRef } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

import { SectionList } from "@/components/trip/SectionList";
import { TRIP_SECTIONS } from "@/components/trip/sections";
import { BottomBar, bottomBarItemClass } from "@/components/ui/BottomBar";
import type { TripTab } from "@/lib/trip-header";

const IN_MORE: TripTab[] = ["packing", "preferences"];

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
    <BottomBar label="Trip sections">
      {TRIP_SECTIONS.filter(({ tab }) => !IN_MORE.includes(tab)).map(
        ({ tab, name, path, icon: Icon }) => (
          <li key={tab} className="min-w-0 flex-1">
            <Link
              href={`/trips/${tripId}${path}`}
              aria-current={activeTab === tab ? "page" : undefined}
              className={bottomBarItemClass}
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
          className={`${bottomBarItemClass} ${inMore ? "font-bold text-ink" : ""}`}
        >
          <MoreHorizontal size={23} aria-hidden />
          More
        </button>
        <div
          ref={more}
          id={moreId}
          popover="auto"
          onClick={() => more.current?.hidePopover()}
          className="inset-auto bottom-[4.75rem] right-3 m-0 w-64 rounded-3xl border border-stone-200 bg-card p-2 text-ink shadow-xl"
        >
          <SectionList tripId={tripId} activeTab={activeTab} status={status} only={IN_MORE} />
        </div>
      </li>
    </BottomBar>
  );
}
