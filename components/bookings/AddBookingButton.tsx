"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

import { BookingDialog } from "@/components/bookings/BookingDialog";

/** Opens the booking dialog in create mode. Every member gets one: viewers add private bookings. */
export function AddBookingButton({
  tripId,
  destination,
  canEdit,
}: {
  tripId: string;
  destination: string | null;
  canEdit: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-full bg-pine px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-pine-dark"
      >
        <Plus size={16} />
        Add booking
      </button>
      {open && (
        <BookingDialog
          tripId={tripId}
          booking={null}
          destination={destination}
          canShare={canEdit}
          canHide
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
