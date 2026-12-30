import { Plane, TrainFront } from "lucide-react";

import type { Booking } from "@/types";

/**
 * From and To side by side with a dotted line between them, the way a
 * boarding pass shows it. The line takes the color of --day.
 */
export function JourneyRoute({
  booking,
  departs,
  arrives,
}: {
  booking: Booking;
  /** What to print under each end, such as "Thu 23:15"; may have two lines. */
  departs: string | null;
  arrives: string | null;
}) {
  const flying = booking.type === "FLIGHT";
  const Icon = flying ? Plane : TrainFront;
  const line = <span className="min-w-1 flex-1 border-t-2 border-dotted border-(--day)" />;
  return (
    // The dates line up when only one of the names takes two lines.
    <div className={`flex gap-2.5 ${departs && arrives ? "items-end" : "items-center"}`}>
      <End verb="From" place={booking.fromPlace ?? ""} when={departs} />
      <span aria-hidden className="flex min-w-8 flex-1 items-center gap-1.5 self-center text-(--day)">
        {line}
        <Icon size={22} className={`shrink-0 ${flying ? "rotate-45" : ""}`} />
        {line}
      </span>
      <End verb="to" place={booking.toPlace ?? ""} when={arrives} alignEnd />
    </div>
  );
}

function End({
  verb,
  place,
  when,
  alignEnd = false,
}: {
  verb: string;
  place: string;
  when: string | null;
  alignEnd?: boolean;
}) {
  // Airport codes get the big type; station and city names wouldn't fit.
  const code = place.length <= 4;
  return (
    <p className={`${code ? "shrink-0" : "min-w-0 max-w-[46%]"} ${alignEnd ? "text-right" : ""}`}>
      <span className="sr-only">{verb} </span>
      <span className={`block font-display font-bold [overflow-wrap:anywhere] ${code ? "text-3xl leading-none" : "text-lg leading-tight"}`}>
        {place}
      </span>
      {when && <span className="mt-1 block whitespace-pre-line text-[0.95rem] leading-snug tabular-nums">{when}</span>}
    </p>
  );
}
