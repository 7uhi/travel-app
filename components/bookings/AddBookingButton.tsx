"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

import { BookingDialog } from "@/components/bookings/BookingDialog";

/** Opens the booking dialog in create mode. Every member gets one: viewers add private bookings. */
export function AddBookingButton({
  tripId,
  destination,
  currency,
  canEdit,
}: {
  tripId: string;
  destination: string | null;
  currency: string;
  canEdit: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-page transition-colors hover:bg-ink-soft"
      >
        <Plus size={16} />
        Add booking
      </button>
      {open && (
        <BookingDialog
          tripId={tripId}
          booking={null}
          destination={destination}
          currency={currency}
          canShare={canEdit}
          canHide
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
