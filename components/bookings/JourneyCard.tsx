import Link from "next/link";

import { JourneyRoute } from "@/components/bookings/JourneyRoute";
import { formatWeekday } from "@/lib/format";
import type { Booking } from "@/types";

/** A flight or train on its day of the plan. */
export function JourneyCard({
  booking,
  day,
  href,
}: {
  booking: Booking;
  /** "YYYY-MM-DD"; an end on another day says which. */
  day: string;
  /** Where its details are; null in the sample trip. */
  href: string | null;
}) {
  const when = (date: string | null, time: string | null) =>
    [date && date !== day && formatWeekday(date, "short"), time].filter(Boolean).join(" ") || null;
  return (
    <div
      role="group"
      aria-label={`${booking.title}, ${booking.fromPlace} to ${booking.toPlace}`}
      className="rounded-2xl bg-white px-4 py-3.5 text-ink md:px-3.5"
    >
      <p className="mb-2 text-sm font-semibold text-stone-600">
        {href ? (
          <Link href={href} className="underline-offset-2 hover:underline">
            {booking.title}
          </Link>
        ) : (
          booking.title
        )}
      </p>
      <JourneyRoute
        booking={booking}
        departs={when(booking.startDate, booking.startTime)}
        arrives={when(booking.endDate, booking.endTime)}
      />
    </div>
  );
}
