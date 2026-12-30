"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CalendarDays, MapPin } from "lucide-react";

import { TRIP_SECTIONS } from "@/components/trip/sections";
import { TripFrame, TripHeading, tripDetailClass } from "@/components/trip/TripFrame";
import { Bone, Outline } from "@/components/ui/Outline";
import type { TripTab } from "@/lib/trip-header";

type TripName = { title: string; destination: string; when: string };

/** The trips opened since the app was, so their names stay put between sections. */
const names = new Map<string, TripName>();

/** On every trip page, for TripLoading to use when moving on to the next one. */
export function RememberTripName({ tripId, title, destination, when }: TripName & { tripId: string }) {
  useEffect(() => {
    names.set(tripId, { title, destination, when });
  }, [tripId, title, destination, when]);
  return null;
}

/** An outline of the trip page at the current address, while the page itself loads. */
export function TripLoading() {
  const [, , tripId = "", section = "", step] = usePathname().split("/");

  // A full page of questions, without the trip around it.
  if (step === "onboarding") {
    return (
      <main className="mx-auto max-w-5xl px-4 pt-3 pb-12 sm:px-6">
        <Outline className="space-y-4">
          <Bone className="h-10 w-56 rounded-xl" />
          <Bone className="h-96 rounded-2xl" />
        </Outline>
      </main>
    );
  }

  const isMap = section === "map";
  const active = TRIP_SECTIONS.find(({ path }) => path === `/${section}`);
  const activeTab: TripTab = active?.tab ?? "plan";
  const name = names.get(tripId);

  return (
    <TripFrame
      tripId={tripId}
      activeTab={activeTab}
      status={null}
      heading={
        name ? (
          <TripHeading title={name.title}>
            <span className={tripDetailClass}>
              <MapPin size={16} aria-hidden className="shrink-0" />
              <span className="min-w-0">{name.destination}</span>
            </span>
            <span className={tripDetailClass}>
              <CalendarDays size={16} aria-hidden className="shrink-0" />
              {name.when}
            </span>
          </TripHeading>
        ) : (
          <div aria-hidden className="loading-outline space-y-2">
            <Bone className="h-9 w-56 max-w-full rounded-xl" />
            <Bone className="h-5 w-72 max-w-full rounded-lg" />
            {/* The place and the dates share a line on wider screens. */}
            <Bone className="h-5 w-48 rounded-lg sm:hidden" />
          </div>
        )
      }
      controls={<Bone className="h-10 w-28 rounded-full" />}
    >
      {activeTab === "plan" ? (
        <h2 className="sr-only">{isMap ? "Map" : "Plan"}</h2>
      ) : (
        <h2 className="mb-4 font-display text-2xl font-bold">
          {/* Ideas opens with the polls. */}
          {activeTab === "ideas" ? "Polls" : active?.name}
        </h2>
      )}
      <Outline className="space-y-3">
        {activeTab === "plan" && <Bone className="mb-4 h-11 rounded-xl" />}
        {isMap ? (
          <Bone className="h-[60dvh] rounded-2xl" />
        ) : (
          [0, 1, 2].map((card) => <Bone key={card} className="h-32 rounded-2xl" />)
        )}
      </Outline>
    </TripFrame>
  );
}
