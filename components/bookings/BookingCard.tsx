"use client";

import { useState } from "react";
import { Copy, ExternalLink, Lock, MapPin, Pencil } from "lucide-react";

import { BookingCost } from "@/components/bookings/BookingCost";
import { BookingDialog } from "@/components/bookings/BookingDialog";
import { BOOKING_ICONS } from "@/components/bookings/icons";
import { JourneyRoute } from "@/components/bookings/JourneyRoute";
import type { Member } from "@/components/expenses/ExpenseDialog";
import { BOOKING_TYPES, bookingMoments, isJourney } from "@/lib/bookings";
import { formatDayDate } from "@/lib/format";
import { linkLabel } from "@/lib/links";
import { mapsSearchUrl } from "@/lib/maps";
import type { Booking } from "@/types";

export function BookingCard({
  booking,
  destination,
  currency,
  members = [],
  currentUserId = null,
  canEdit = false,
  readOnly = false,
}: {
  booking: Booking;
  destination: string | null;
  /** The trip's. */
  currency: string;
  members?: Member[];
  currentUserId?: string | null;
  /** Whether this person may edit the trip; anyone may edit their private bookings. */
  canEdit?: boolean;
  /** Without internet nobody can change anything. */
  readOnly?: boolean;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const Icon = BOOKING_ICONS[booking.type];
  const journey = isJourney(booking.type) && booking.fromPlace && booking.toPlace;

  return (
    <li className="rounded-2xl bg-stone-100 p-5">
      <div className="flex items-start gap-3.5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
          <Icon size={20} aria-hidden />
        </span>
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 max-w-full font-medium">{booking.title}</h3>
            {booking.isPrivate && (
              <span className="flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-medium text-stone-600">
                <Lock size={10} aria-hidden />
                Only you
              </span>
            )}
          </div>
          <p className="sr-only">{BOOKING_TYPES[booking.type].name}</p>

          {!journey && (
            <dl className="mt-1 text-sm text-stone-600">
              {bookingMoments(booking).map((moment) => (
                <div key={moment.key} className="flex flex-wrap gap-x-1.5">
                  <dt>{moment.label}</dt>
                  <dd className="font-medium tabular-nums text-ink">
                    {formatDayDate(moment.date)}
                    {moment.time && `, ${moment.time}`}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {!readOnly && (canEdit || booking.isPrivate) && (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            aria-label={`Edit ${booking.title}`}
            className="-mr-2.5 mt-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-200 hover:text-ink"
          >
            <Pencil size={15} />
          </button>
        )}
      </div>

      {/* Below the icon and the edit button, so it has the card's full width. */}
      <div className="mt-3">
        {journey && (
          <div className="day-color-0 rounded-2xl bg-card p-4">
            <JourneyRoute
              booking={booking}
              departs={dayAndTime(booking.startDate, booking.startTime)}
              arrives={dayAndTime(booking.endDate, booking.endTime)}
            />
          </div>
        )}

        {booking.confirmationCode && <ConfirmationCode code={booking.confirmationCode} />}

        <BookingCost
          booking={booking}
          currency={currency}
          members={members}
          currentUserId={currentUserId}
          canEdit={canEdit}
          readOnly={readOnly}
        />

        {(booking.locationName || booking.link) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {booking.locationName && (
              <a
                href={mapsSearchUrl(booking.locationName, destination)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-w-0 max-w-full items-center gap-1 py-1 text-brand underline-offset-2 hover:underline"
              >
                <MapPin size={12} className="shrink-0" aria-hidden />
                <span className="min-w-0">{booking.locationName}</span>
                <span className="sr-only">(open in Google Maps)</span>
              </a>
            )}
            {booking.link && (
              <a
                href={booking.link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-w-0 max-w-full items-center gap-1 py-1 text-brand underline-offset-2 hover:underline"
              >
                <ExternalLink size={12} className="shrink-0" aria-hidden />
                <span className="min-w-0">{linkLabel(booking.link)}</span>
              </a>
            )}
          </p>
        )}

        {booking.notes && (
          <p className="mt-2 whitespace-pre-line text-sm text-stone-600">{booking.notes}</p>
        )}
        {!booking.isPrivate && booking.createdBy && (
          <p className="mt-2 text-xs text-stone-600">
            Added by {booking.createdBy.name ?? "a member"}
          </p>
        )}
      </div>

      {editOpen && (
        <BookingDialog
          tripId={booking.tripId}
          booking={booking}
          destination={destination}
          currency={currency}
          canShare={canEdit}
          canHide={booking.isPrivate || booking.createdBy?.id === currentUserId}
          onClose={() => setEditOpen(false)}
        />
      )}
    </li>
  );
}

function dayAndTime(date: string | null, time: string | null): string | null {
  return date && [formatDayDate(date), time].filter(Boolean).join("\n");
}

function ConfirmationCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Not allowed here; the number is on screen to select by hand.
    }
  }

  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm">
      <span className="text-stone-600">Confirmation</span>
      <span className="min-w-0 font-mono font-medium [overflow-wrap:anywhere]">{code}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy confirmation number ${code}`}
        className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-brand-dark transition-colors hover:bg-brand-soft"
      >
        <Copy size={12} aria-hidden />
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </p>
  );
}
