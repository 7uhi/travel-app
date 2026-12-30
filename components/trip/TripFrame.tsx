import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { TopNav } from "@/components/HomeTabs";
import { SectionList } from "@/components/trip/SectionList";
import { TripTabBar } from "@/components/trip/TripTabBar";
import type { TripTab } from "@/lib/trip-header";

/**
 * Where everything on a trip page goes: the trip's name and controls on top,
 * and its sections in a list on the left, or in a bar at the bottom of a
 * phone. TripShell fills it in, and TripLoading while the trip isn't there yet,
 * so nothing moves when it arrives.
 */
export function TripFrame({
  tripId,
  activeTab,
  status,
  heading,
  controls,
  aside,
  children,
}: {
  /** Null for the /preview sample, which has no sections as there's no real trip behind it. */
  tripId: string | null;
  activeTab: TripTab;
  status: Record<TripTab, string> | null;
  /** The trip's name and what's under it. */
  heading: React.ReactNode;
  controls?: React.ReactNode;
  /** Below the section list on wider screens. */
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const sample = tripId === null;

  return (
    <div
      className={`mx-auto px-4 pt-4 sm:px-6 md:pb-14 md:pt-4 ${
        // The sample has no section list beside it, so it needs less room.
        sample ? "max-w-3xl pb-10" : "max-w-5xl pb-28"
      }`}
    >
      {!sample && <TopNav activeTab="trips" within />}

      {/* On a phone the controls share the first row with the way back, so the
          trip's name gets the full width below them. */}
      <header
        className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] ${
          sample ? "" : "md:mt-7 md:grid-cols-[minmax(0,1fr)_auto]"
        }`}
      >
        <Link
          href={sample ? "/" : "/trips"}
          aria-label={sample ? "Back to the home page" : "All trips"}
          className={`-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-stone-100 sm:mt-0.5 ${
            // The tabs above it lead there on wider screens.
            sample ? "" : "md:hidden"
          }`}
        >
          <ChevronLeft size={24} aria-hidden />
        </Link>
        <div className="order-3 col-span-2 mt-1.5 min-w-0 sm:order-none sm:col-span-1 sm:mt-0">
          {heading}
        </div>
        <div className="flex items-center justify-end gap-2 sm:pt-0.5">{controls}</div>
      </header>

      {sample ? (
        <main className="mt-6">{children}</main>
      ) : (
        <div className="mt-5 md:mt-6 md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="hidden space-y-5 md:sticky md:top-6 md:block">
            <nav aria-label="Trip sections">
              <SectionList tripId={tripId} activeTab={activeTab} status={status} />
            </nav>
            {aside}
          </div>
          <main className="min-w-0">{children}</main>
        </div>
      )}

      {!sample && <TripTabBar tripId={tripId} activeTab={activeTab} status={status} />}
    </div>
  );
}

/** The trip's name, and a line of details such as the place and the dates. */
export function TripHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="sm:pt-0.5 font-display text-[1.75rem] font-bold leading-tight sm:text-4xl">
        {title}
      </h1>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-stone-600">
        {children}
      </div>
    </>
  );
}

export const tripDetailClass = "flex min-w-0 max-w-full items-center gap-1.5";
