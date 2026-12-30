"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

import {
  addActivityToDay,
  deleteActivity,
  updateActivity,
  type AddActivityInput,
} from "@/actions/trip";
import { Dialog } from "@/components/ui/Dialog";
import {
  Field,
  FormError,
  inputClass,
  MoneyInput,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui/form";
import { PlaceField, pickedSpot } from "@/components/ui/PlaceField";
import { ACTIVITY_TYPES, guessActivityType } from "@/lib/activity-types";
import { formatDayDate, formatTime } from "@/lib/format";
import { INTEREST_LABELS } from "@/lib/preference-questions";
import type { SkipNotes } from "@/lib/preference-summary";
import type { Activity, ActivityType, InterestTag, TripDayWithActivities } from "@/types";

/**
 * Create/edit dialog for an itinerary activity. Create mode when `activity`
 * is null. The time field is wall-clock ("HH:mm") and is combined with the
 * day's date as UTC, matching the codebase's UTC-everywhere convention.
 *
 * Mounted only while open, so it renders the Dialog permanently open and
 * unmounting it is what closes it (and hands focus back to the opener).
 */
export function ActivityDialog({
  day,
  days,
  activity,
  currency,
  destination,
  skipNotes,
  onMove,
  onClose,
}: {
  day: TripDayWithActivities;
  /** The days an activity can move to. */
  days: TripDayWithActivities[];
  activity: Activity | null;
  currency: string;
  destination: string | null;
  /** Shown when the activity is something a member would skip. */
  skipNotes: SkipNotes;
  /** Called with the new day once an activity has moved there. */
  onMove: (day: TripDayWithActivities) => void;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [title, setTitle] = useState(activity?.title ?? "");
  const [location, setLocation] = useState(activity?.locationName ?? "");
  const [pickedType, setPickedType] = useState<ActivityType | null>(null);
  /** From the place that was just picked. */
  const [placeType, setPlaceType] = useState<InterestTag | null>(null);
  // A guess from the words alone isn't saved, so it can follow a new title.
  const savedType =
    pickedType ??
    (placeType && guessActivityType(title, location, placeType)) ??
    activity?.type ??
    null;
  const type = savedType ?? guessActivityType(title, location) ?? "OTHER";
  const note = type !== "OTHER" && skipNotes[type];
  const canMove = activity !== null && days.length > 1;

  function close() {
    if (!pending) onClose();
  }

  // Not a form action: React would reset the fields after an error.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const text = (name: string) => {
        const v = String(formData.get(name) ?? "").trim();
        return v === "" ? null : v;
      };
      const num = (name: string) => {
        const v = String(formData.get(name) ?? "").trim();
        return v === "" ? null : Number(v);
      };

      const chosenDay = days.find((d) => d.id === formData.get("tripDayId")) ?? day;
      const timeRaw = String(formData.get("time") ?? "").trim();
      const payload: AddActivityInput = {
        title,
        description: text("description"),
        time: timeRaw ? `${chosenDay.date.slice(0, 10)}T${timeRaw}:00.000Z` : null,
        locationName: text("locationName"),
        locationSpot: pickedSpot(formData, "locationName"),
        cost: num("cost"),
        type: savedType,
      };

      const result = activity
        ? await updateActivity(activity.id, payload, chosenDay.id)
        : await addActivityToDay(day.id, payload);

      if (!result.success) {
        setError(result.error);
        return;
      }
      if (chosenDay.id !== day.id) onMove(chosenDay);
      router.refresh();
      onClose();
    });
  }

  function handleDelete() {
    if (!activity) return;
    if (!window.confirm("Delete this activity?")) return;
    startTransition(async () => {
      const result = await deleteActivity(activity.id);
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog
      open
      onClose={close}
      title={activity ? "Edit activity" : "Add activity"}
      description={canMove ? undefined : formatDayDate(day.date)}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" required>
          <input
            name="title"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Museum visit"
            className={inputClass}
            data-autofocus
          />
        </Field>

        <Field label="Notes">
          <textarea
            name="description"
            rows={2}
            defaultValue={activity?.description ?? ""}
            placeholder="Anything the group should know"
            className={`${inputClass} resize-none`}
          />
        </Field>

        {canMove && (
          <Field label="Day" required>
            <select name="tripDayId" required defaultValue={day.id} className={inputClass}>
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  {formatDayDate(d.date)}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="field-row">
          <Field label="Time">
            <input
              name="time"
              type="time"
              defaultValue={activity?.time ? formatTime(activity.time) : ""}
              className={inputClass}
            />
          </Field>
          <Field label="Cost">
            {/* Planned costs are estimates, so cents are fine in any currency. */}
            <MoneyInput
              currency={currency}
              name="cost"
              min="0"
              step="0.01"
              defaultValue={activity?.cost ?? ""}
              placeholder="0"
            />
          </Field>
        </div>

        <PlaceField
          kind="location"
          label="Location"
          name="locationName"
          placeholder="Place or address"
          defaultValue={activity?.locationName ?? ""}
          maxLength={200}
          destination={destination}
          onChange={(value, picked) => {
            setLocation(value);
            setPlaceType(picked?.type ?? null);
          }}
        />

        <div>
          <Field label="Type">
            <select
              value={type}
              onChange={(event) => setPickedType(event.target.value as ActivityType)}
              className={inputClass}
            >
              {ACTIVITY_TYPES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <p role="status" className="text-sm text-stone-600">
            {note && (
              <span className="mt-1.5 block">
                <span className="font-semibold text-ink">{INTEREST_LABELS[type]}:</span> {note.full}
              </span>
            )}
          </p>
        </div>

        <FormError message={error} />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {activity ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={pending}
              className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 size={14} />
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="ml-auto flex flex-wrap justify-end gap-3">
            <button type="button" onClick={close} className={secondaryButtonClass}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={primaryButtonClass}>
              {pending ? "Saving…" : activity ? "Save changes" : "Add activity"}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
