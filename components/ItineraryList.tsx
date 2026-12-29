"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, MapPin, Pencil, Plus } from "lucide-react";

import { ActivityDialog } from "@/components/itinerary/ActivityDialog";
import { formatCurrency, formatDayDate, formatTime } from "@/lib/format";
import { mapsSearchUrl } from "@/lib/maps";
import type { Activity, TripDayWithActivities } from "@/types";

interface ItineraryListProps {
  days: TripDayWithActivities[];
  currency?: string;
  /** Narrows map searches for activity locations. */
  destination?: string | null;
  /** Whether location fields suggest places while typing. */
  suggestPlaces?: boolean;
  /** OWNER/EDITOR viewers get add/edit affordances; viewers are read-only. */
  canEdit?: boolean;
}

interface DialogState {
  day: TripDayWithActivities;
  activity: Activity | null;
}

export function ItineraryList({
  days,
  currency = "USD",
  destination = null,
  suggestPlaces = false,
  canEdit = false,
}: ItineraryListProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dialog, setDialog] = useState<DialogState | null>(null);

  if (days.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-sm text-stone-500">
        This trip has no days yet.
      </div>
    );
  }

  const allCollapsed = days.every((day) => collapsed[day.id]);

  function toggleDay(id: string) {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleAll() {
    setCollapsed(
      allCollapsed
        ? {}
        : Object.fromEntries(days.map((day) => [day.id, true])),
    );
  }

  const activityTotal = days.reduce((n, day) => n + day.activities.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-stone-600">
          {days.length} {days.length === 1 ? "day" : "days"} · {activityTotal}{" "}
          {activityTotal === 1 ? "activity" : "activities"}
        </p>
        <button
          type="button"
          onClick={toggleAll}
          className="text-sm font-medium text-pine transition-colors hover:text-pine-dark"
        >
          {allCollapsed ? "Expand all" : "Collapse all"}
        </button>
      </div>

      <ol className="space-y-4">
        {days.map((day, index) => (
          <DayCard
            key={day.id}
            day={day}
            dayNumber={index + 1}
            currency={currency}
            destination={destination}
            canEdit={canEdit}
            isCollapsed={Boolean(collapsed[day.id])}
            onToggle={() => toggleDay(day.id)}
            onAdd={() => setDialog({ day, activity: null })}
            onEdit={(activity) => setDialog({ day, activity })}
          />
        ))}
      </ol>

      {dialog && (
        <ActivityDialog
          day={dialog.day}
          activity={dialog.activity}
          currency={currency}
          destination={destination}
          suggestPlaces={suggestPlaces}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function DayCard({
  day,
  dayNumber,
  currency,
  destination,
  canEdit,
  isCollapsed,
  onToggle,
  onAdd,
  onEdit,
}: {
  day: TripDayWithActivities;
  dayNumber: number;
  currency: string;
  destination: string | null;
  canEdit: boolean;
  isCollapsed: boolean;
  onToggle: () => void;
  onAdd: () => void;
  onEdit: (activity: Activity) => void;
}) {
  const dayCost = day.activities.reduce((sum, a) => sum + (a.cost ?? 0), 0);
  const count = day.activities.length;

  return (
    <li className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!isCollapsed}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-stone-50"
      >
        <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-pine-soft text-pine">
          <span className="text-[9px] font-semibold uppercase tracking-widest">
            Day
          </span>
          <span className="text-base font-semibold leading-none">
            {dayNumber}
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block font-medium">{formatDayDate(day.date)}</span>
          <span className="block text-xs text-stone-500">
            {count === 0
              ? "Free day"
              : `${count} ${count === 1 ? "activity" : "activities"}`}
          </span>
        </span>

        {dayCost > 0 && (
          <span className="shrink-0 text-sm font-medium tabular-nums text-stone-600">
            {formatCurrency(dayCost, currency)}
          </span>
        )}
        <ChevronDown
          size={18}
          className={`shrink-0 text-stone-400 transition-transform ${
            isCollapsed ? "" : "rotate-180"
          }`}
        />
      </button>

      {!isCollapsed && (
        <>
          {count === 0 ? (
            !canEdit && (
              <div className="px-5 pb-5">
                <p className="rounded-xl border border-dashed border-stone-200 px-4 py-3 text-sm text-stone-500">
                  Nothing planned yet.
                </p>
              </div>
            )
          ) : (
            <ul className="divide-y divide-stone-100 border-t border-stone-100">
              {day.activities.map((activity) => (
                <ActivityRow
                  key={activity.id}
                  activity={activity}
                  currency={currency}
                  destination={destination}
                  onEdit={canEdit ? () => onEdit(activity) : undefined}
                />
              ))}
            </ul>
          )}

          {canEdit && (
            <div className={`px-5 pb-4 ${count === 0 ? "" : "pt-3"}`}>
              <button
                type="button"
                onClick={onAdd}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-500 transition-colors hover:border-pine hover:text-pine"
              >
                <Plus size={15} />
                Add activity
              </button>
            </div>
          )}
        </>
      )}
    </li>
  );
}

function ActivityRow({
  activity,
  currency,
  destination,
  onEdit,
}: {
  activity: Activity;
  currency: string;
  destination: string | null;
  onEdit?: () => void;
}) {
  return (
    <li className="group grid grid-cols-[3.5rem_minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-5 py-4 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto_auto] sm:gap-x-4">
      <div className="pt-0.5">
        {activity.time ? (
          <span className="inline-block rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-medium tabular-nums text-stone-600">
            {formatTime(activity.time)}
          </span>
        ) : (
          <span className="text-xs italic text-stone-500">Anytime</span>
        )}
      </div>

      <div className="min-w-0">
        <p className="font-medium leading-snug">{activity.title}</p>
        {activity.description && (
          <ActivityDescription text={activity.description} />
        )}
        {activity.locationName && (
          <a
            href={mapsSearchUrl(activity.locationName, destination)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 flex w-fit max-w-full items-center gap-1 py-1 text-xs text-pine underline-offset-2 transition-colors hover:underline"
          >
            <MapPin size={12} className="shrink-0" aria-hidden />
            <span className="min-w-0">{activity.locationName}</span>
            <span className="sr-only">(open in Google Maps)</span>
          </a>
        )}
      </div>

      {activity.cost !== null && activity.cost > 0 && (
        <p className="col-start-2 row-start-2 pt-0.5 text-sm font-medium tabular-nums text-stone-600 sm:col-start-3 sm:row-start-1">
          {formatCurrency(activity.cost, currency)}
        </p>
      )}

      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${activity.title}`}
          className="col-start-3 row-start-1 self-start rounded-full p-1.5 text-stone-500 sm:col-start-4 transition-colors hover:bg-stone-100 hover:text-ink sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus:opacity-100"
        >
          <Pencil size={14} />
        </button>
      )}
    </li>
  );
}

/**
 * Long notes (meeting points, booking references) are clamped to two lines to
 * keep the day scannable, with an inline toggle to read the rest — so viewers,
 * who have no edit dialog to open, can still see everything.
 */
function ActivityDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <>
      <p
        id={id}
        ref={ref}
        className={`mt-0.5 whitespace-pre-line text-sm leading-relaxed text-stone-500 ${
          expanded ? "" : "line-clamp-2"
        }`}
      >
        {text}
      </p>
      {(clamped || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-xs font-medium text-pine transition-colors hover:text-pine-dark"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}
