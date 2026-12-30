"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

import { addBooking, deleteBooking, updateBooking } from "@/actions/bookings";
import { Dialog } from "@/components/ui/Dialog";
import {
  Field,
  FormError,
  MoneyInput,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui/form";
import { PlaceField, pickedSpot } from "@/components/ui/PlaceField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { BOOKING_TYPES, isJourney } from "@/lib/bookings";
import type { Booking, BookingInput, BookingType } from "@/types";

/**
 * Create/edit dialog for a booking. Create mode when `booking` is null.
 * Mounted only while open, so unmounting it is what closes the Dialog.
 */
export function BookingDialog({
  tripId,
  booking,
  destination,
  currency,
  canShare,
  canHide,
  onClose,
}: {
  tripId: string;
  booking: Booking | null;
  destination: string | null;
  /** The trip's. */
  currency: string;
  /** May this person make it visible to the group, and to only themselves? */
  canShare: boolean;
  canHide: boolean;
  onClose: () => void;
}) {
  const [type, setType] = useState<BookingType>(booking?.type ?? "FLIGHT");
  const [isPrivate, setIsPrivate] = useState(booking?.isPrivate ?? !canShare);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const words = BOOKING_TYPES[type];

  function close() {
    if (!pending) onClose();
  }

  function run(action: () => ReturnType<typeof deleteBooking>) {
    startTransition(async () => {
      const result = await action();
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  // Not a form action: React would reset the fields after an error.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || null;
    const input: BookingInput = {
      type,
      title: text("title") ?? "",
      confirmationCode: text("confirmationCode"),
      startDate: text("startDate"),
      startTime: text("startTime"),
      endDate: text("endDate"),
      endTime: text("endTime"),
      fromPlace: text("fromPlace"),
      toPlace: text("toPlace"),
      locationName: text("locationName"),
      locationSpot: pickedSpot(form, "locationName"),
      link: text("link"),
      notes: text("notes"),
      cost: text("cost") === null ? null : Number(text("cost")),
      isPrivate,
    };
    run(() => (booking ? updateBooking(booking.id, input) : addBooking(tripId, input)));
  }

  return (
    <Dialog open onClose={close} title={booking ? "Edit booking" : "Add booking"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Type">
          <select
            value={type}
            onChange={(event) => setType(event.target.value as BookingType)}
            className={inputClass}
          >
            {Object.entries(BOOKING_TYPES).map(([value, { name }]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Title" required>
          <input
            name="title"
            required
            maxLength={80}
            defaultValue={booking?.title ?? ""}
            placeholder={words.titleExample}
            className={inputClass}
            data-autofocus
          />
        </Field>

        {isJourney(type) && (
          <div className="field-row">
            <Endpoint label="From" name="fromPlace" type={type} value={booking?.fromPlace} />
            <Endpoint label="To" name="toPlace" type={type} value={booking?.toPlace} />
          </div>
        )}

        <When label={words.start} name="start" date={booking?.startDate} time={booking?.startTime} />
        <When label={words.end} name="end" date={booking?.endDate} time={booking?.endTime} />

        <Field label="Confirmation number">
          <input
            name="confirmationCode"
            maxLength={40}
            autoComplete="off"
            defaultValue={booking?.confirmationCode ?? ""}
            placeholder="ABC123"
            className={inputClass}
          />
        </Field>

        <Field label="Total cost">
          <MoneyInput
            currency={currency}
            name="cost"
            min="0"
            step="0.01"
            defaultValue={booking?.cost ?? ""}
            placeholder="0"
          />
        </Field>

        {/* From and To say it for a journey, but keep what's already filled in. */}
        {(!isJourney(type) || booking?.locationName) && (
          <PlaceField
            kind="location"
            label="Location"
            name="locationName"
            placeholder="Place or address"
            defaultValue={booking?.locationName ?? ""}
            maxLength={80}
            destination={destination}
          />
        )}

        <Field label="Link">
          <input
            name="link"
            maxLength={500}
            defaultValue={booking?.link ?? ""}
            placeholder="Paste a link"
            className={inputClass}
          />
        </Field>

        <Field label="Notes">
          <textarea
            name="notes"
            rows={2}
            maxLength={500}
            defaultValue={booking?.notes ?? ""}
            placeholder="Terminal, door code, who to call"
            className={`${inputClass} resize-none`}
          />
        </Field>

        <div>
          {canShare && canHide && (
            <SegmentedControl
              legend="Who can see it"
              showLegend
              options={[
                ["shared", "Everyone"],
                ["private", "Only me"],
              ]}
              value={isPrivate ? "private" : "shared"}
              onChange={(value) => setIsPrivate(value === "private")}
            />
          )}
          <p className="mt-1.5 text-xs text-stone-600">
            {isPrivate
              ? "Only you can see this booking. Its cost isn't part of the group's budget."
              : "Everyone on the trip can see this, including the confirmation number."}
          </p>
        </div>

        <FormError message={error} />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {booking && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Delete this booking from Roam? This doesn't cancel the reservation.")) {
                  run(() => deleteBooking(booking.id));
                }
              }}
              disabled={pending}
              className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 size={14} />
              Delete
            </button>
          )}
          <div className="ml-auto flex flex-wrap justify-end gap-3">
            <button type="button" onClick={close} className={secondaryButtonClass}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={primaryButtonClass}>
              {pending ? "Saving…" : booking ? "Save changes" : "Add booking"}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/** Where a flight or train starts or ends. */
function Endpoint({
  label,
  name,
  type,
  value,
}: {
  label: "From" | "To";
  name: string;
  type: BookingType;
  value?: string | null;
}) {
  const [from, to] = type === "FLIGHT" ? ["EWR", "LIS"] : ["Lisbon", "Porto"];
  return (
    <Field label={label}>
      <input
        name={name}
        maxLength={40}
        autoComplete="off"
        defaultValue={value ?? ""}
        placeholder={label === "From" ? from : to}
        className={inputClass}
      />
    </Field>
  );
}

/** A day and a time side by side, both optional. */
function When({
  label,
  name,
  date,
  time,
}: {
  label: string;
  name: string;
  date?: string | null;
  time?: string | null;
}) {
  return (
    <div className="field-row">
      <Field label={label}>
        <input type="date" name={`${name}Date`} defaultValue={date ?? ""} className={inputClass} />
      </Field>
      <Field label="Time">
        <input
          type="time"
          name={`${name}Time`}
          aria-label={`${label} time`}
          defaultValue={time ?? ""}
          className={inputClass}
        />
      </Field>
    </div>
  );
}
