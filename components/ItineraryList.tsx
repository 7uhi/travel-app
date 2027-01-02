"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Info, Pencil, Plus } from "lucide-react";

import { BOOKING_ICONS } from "@/components/bookings/icons";
import { JourneyCard } from "@/components/bookings/JourneyCard";
import { CommentsButton } from "@/components/comments/CommentsButton";
import { DayToggle } from "@/components/itinerary/DayToggle";
import { ActivityDialog } from "@/components/itinerary/ActivityDialog";
import { activityType } from "@/lib/activity-types";
import { bookingStops, type BookingMoment, type BookingStop } from "@/lib/bookings";
import { closeDays, useDaysClosed } from "@/lib/closed-days";
import { dayColor, minutes } from "@/lib/day-plan";
import { formatCurrency, formatMonthDay, formatTime, formatWeekday } from "@/lib/format";
import { mapsSearchUrl } from "@/lib/maps";
import type { SkipNotes } from "@/lib/preference-summary";
import type { Activity, Booking, CommentCounts, TripDayWithActivities } from "@/types";

interface ItineraryListProps {
  days: TripDayWithActivities[];
  /** Shown on the days they start and end. */
  bookings?: Booking[];
  /** Where booking details are; null in the sample trip. */
  bookingsHref?: string | null;
  /** The day a phone opens on, counted from 0. */
  initialDay?: number;
  currency?: string;
  /** Narrows map searches for activity locations. */
  destination?: string | null;
  /** OWNER/EDITOR viewers get add/edit affordances; viewers are read-only. */
  canEdit?: boolean;
  /** What to say beside activities that a member would skip. */
  skipNotes?: SkipNotes;
  /** Without them, such as in the sample trip, there's no commenting. */
  comments?: CommentCounts;
}

interface DialogState {
  day: TripDayWithActivities;
  activity: Activity | null;
}

/**
 * The plan, a color per day. A phone shows one day at a time, filled with its
 * color, under a row of day buttons; wider screens list every day, with its
 * date on the left, and can close each one. It's one set of markup, so an open
 * dialog survives turning the phone.
 */
export function ItineraryList({
  days,
  bookings = [],
  bookingsHref = null,
  initialDay = 0,
  currency = "USD",
  destination = null,
  canEdit = false,
  skipNotes = {},
  comments,
}: ItineraryListProps) {
  const [picked, setPicked] = useState(initialDay);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  // Changing the trip's dates can leave fewer days than were there before.
  const current = Math.min(picked, days.length - 1);

  // On a long trip the current day's button can start out of view.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.children[current] as HTMLElement | undefined;
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [current]);

  if (days.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-600">
        This trip has no days yet.
      </div>
    );
  }

  const stops = bookingStops(bookings, days.map(isoDay));

  return (
    <>
      <div
        ref={tabs}
        role="group"
        aria-label="Days"
        className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 md:hidden"
      >
        {days.map((day, index) => {
          const unread = unreadOn(day, comments);
          return (
            <button
              key={day.id}
              type="button"
              onClick={() => setPicked(index)}
              aria-pressed={index === current}
              aria-label={`${formatWeekday(day.date)}, ${formatMonthDay(day.date)}${
                unread > 0 ? `, ${newComments(unread)}` : ""
              }`}
              className={`${dayColor(index)} relative min-w-[4.5rem] flex-1 rounded-t-2xl bg-(--day-tint) dark:rounded-2xl pb-2 pt-2 text-center text-(--day) focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-current aria-pressed:bg-(--day) aria-pressed:text-page`}
            >
              <span className="block text-[0.95rem] font-semibold leading-5">
                {formatWeekday(day.date, "short")}
              </span>
              <span className="block font-display text-2xl font-bold leading-7">
                {new Date(day.date).getUTCDate()}
              </span>
              {unread > 0 && (
                <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-current" />
              )}
            </button>
          );
        })}
      </div>

      {/* On a phone the day covers the last 1px of the buttons: Safari can
          round the two edges apart and show the page between them. */}
      <ol className="relative -mx-4 max-md:-mt-px sm:-mx-6 md:mx-0 md:space-y-2.5">
        {days.map((day, index) => (
          <DayBoard
            key={day.id}
            day={day}
            className={`${dayColor(index)} ${index === current ? "flex" : "hidden md:flex"}`}
            stops={stops.get(isoDay(day)) ?? []}
            bookingsHref={bookingsHref}
            currency={currency}
            destination={destination}
            skipNotes={skipNotes}
            comments={comments}
            onAdd={canEdit ? () => setDialog({ day, activity: null }) : undefined}
            onEdit={canEdit ? (activity) => setDialog({ day, activity }) : undefined}
          />
        ))}
      </ol>

      {dialog && (
        <ActivityDialog
          day={dialog.day}
          days={days}
          activity={dialog.activity}
          currency={currency}
          destination={destination}
          skipNotes={skipNotes}
          // A phone shows one day, so it follows the activity there.
          onMove={(day) => setPicked(days.indexOf(day))}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

const isoDay = (day: TripDayWithActivities) => day.date.slice(0, 10);

const unreadOn = (day: TripDayWithActivities, comments: CommentCounts = {}) =>
  day.activities.reduce((sum, { id }) => sum + (comments[id]?.unread ?? 0), 0);
const newComments = (count: number) => `${count} new comment${count === 1 ? "" : "s"}`;

function DayBoard({
  day,
  className,
  stops,
  bookingsHref,
  currency,
  destination,
  skipNotes,
  comments,
  onAdd,
  onEdit,
}: {
  day: TripDayWithActivities;
  className: string;
  stops: BookingStop[];
  bookingsHref: string | null;
  currency: string;
  destination: string | null;
  skipNotes: SkipNotes;
  comments?: CommentCounts;
  /** Missing for people who can't change the plan. */
  onAdd?: () => void;
  onEdit?: (activity: Activity) => void;
}) {
  const cost = day.activities.reduce((sum, a) => sum + (a.cost ?? 0), 0);
  // By time, as printed; anything without one comes last.
  const rows = [
    ...stops.map((stop) => ({ time: stop.time, stop, activity: null, number: 0 })),
    ...day.activities.map((activity) => ({
      time: activity.time && formatTime(activity.time),
      stop: null,
      activity,
      number: 0,
    })),
  ].sort((a, b) => minutes(a.time) - minutes(b.time));
  let number = 0;
  for (const row of rows) if (row.activity) row.number = ++number;

  const unread = unreadOn(day, comments);
  const contentId = useId();
  // An empty day is a single line already.
  const closed = useDaysClosed([day.id]) && rows.length > 0;

  return (
    <li
      className={`${className} min-h-[26rem] min-w-0 flex-col overflow-hidden bg-(--panel) text-(--on-panel) max-md:dark:mt-3.5 max-md:dark:rounded-t-3xl md:relative md:min-h-0 md:flex-row md:rounded-2xl md:bg-(--day-tint) md:text-ink`}
    >
      <div className="flex items-end justify-between gap-3 px-5 pt-4 text-(--panel-head) md:w-36 md:shrink-0 md:flex-col md:items-start md:justify-start md:gap-1.5 md:bg-(--day) md:px-4 md:py-3.5 md:text-page">
        <h3 className="min-w-0 font-display text-[2rem] font-bold leading-none md:text-xl md:leading-none">
          <span className="mb-1 block font-sans text-sm font-semibold leading-none">
            {formatMonthDay(day.date)}
          </span>
          {formatWeekday(day.date)}
        </h3>
        {cost > 0 && (
          <p className={`shrink-0 font-semibold tabular-nums leading-tight ${closed ? "md:hidden" : ""}`}>
            {formatCurrency(cost, currency)}
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <DayToggle
          label={`Details for ${formatWeekday(day.date)}, ${formatMonthDay(day.date)}`}
          closed={closed}
          controls={contentId}
          onToggle={() => closeDays([day.id], !closed)}
        />
      )}
      {closed && (
        <div className="hidden min-w-0 flex-1 items-center justify-between gap-4 px-4 md:flex">
          <p className="min-w-0 truncate text-stone-700">
            {rows
              .map(({ stop, activity }) =>
                activity
                  ? activity.title
                  : stop.kind === "journey"
                    ? stop.booking.title
                    : stop.moment.label,
              )
              .join(", ")}
          </p>
          {unread > 0 && (
            <p className="ml-auto shrink-0 text-sm font-semibold text-(--day)">
              {newComments(unread)}
            </p>
          )}
          {cost > 0 && (
            <p className="shrink-0 font-semibold tabular-nums">{formatCurrency(cost, currency)}</p>
          )}
        </div>
      )}

      <div
        id={contentId}
        className={`flex min-w-0 flex-1 flex-col px-5 pb-6 pt-3 md:px-4 md:py-2 ${closed ? "md:hidden" : ""} ${
          rows.length === 0 ? "md:flex-row md:items-center md:justify-between md:gap-4" : ""
        }`}
      >
        {rows.length === 0 ? (
          <p className="py-3 md:py-0 md:text-stone-700">Nothing planned yet.</p>
        ) : (
          <ul>
            {rows.map(({ stop, activity, number }) =>
              activity ? (
                <ActivityRow
                  key={activity.id}
                  activity={activity}
                  number={number}
                  currency={currency}
                  destination={destination}
                  skipNotes={skipNotes}
                  comments={comments}
                  onEdit={onEdit && (() => onEdit(activity))}
                />
              ) : stop.kind === "journey" ? (
                <li key={stop.key} className="py-2 md:max-w-md">
                  <JourneyCard booking={stop.booking} day={isoDay(day)} href={bookingsHref} />
                </li>
              ) : (
                <BookingRow key={stop.key} moment={stop.moment} href={bookingsHref} />
              ),
            )}
          </ul>
        )}

        {onAdd && (
          <div className={`mt-auto pt-4 md:mt-0 md:shrink-0 md:pt-0 ${rows.length > 0 ? "md:py-1.5" : ""}`}>
            <button
              type="button"
              onClick={onAdd}
              className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full bg-(--dot) px-4 font-semibold text-(--on-dot) transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current md:min-h-9 md:w-auto md:whitespace-nowrap md:bg-card md:pl-3 md:pr-4 md:text-sm md:text-(--day) md:transition-colors md:hover:bg-(--day) md:hover:text-page md:hover:opacity-100"
            >
              <Plus size={20} aria-hidden />
              <span>
                Add to {formatWeekday(day.date)}
                <span className="sr-only">, {formatMonthDay(day.date)}</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/** The round marker at the start of a row. */
const markerClass =
  "flex size-9 shrink-0 items-center justify-center rounded-full bg-(--dot) font-display text-lg font-bold text-(--on-dot) md:size-8 md:bg-(--day) md:text-base md:text-page";

/*
 * A row's text. On a phone the time and place share a line under the title;
 * on wider screens md:contents puts the time in a column of its own.
 */
const rowTextClass =
  "min-w-0 flex-1 pt-1 md:grid md:grid-cols-[4.25rem_minmax(0,1fr)_auto] md:gap-x-3";
const titleClass = "font-semibold leading-snug md:col-start-2 md:row-start-1";
const detailClass =
  "mt-0.5 text-[0.95rem] leading-snug md:contents md:text-sm md:leading-normal md:text-stone-700";
const timeClass = "md:col-start-1 md:row-start-1 md:tabular-nums";
const placeClass =
  "underline decoration-current/40 underline-offset-2 hover:decoration-current md:col-start-2 md:justify-self-start";

const rowButtonClass = "flex h-9 items-center justify-center rounded-full transition md:h-8";
const plainButtonClass =
  "hover:bg-black/15 md:text-stone-600 md:hover:bg-card md:hover:text-ink";
/** With a mouse, it shows up once the row is pointed at. */
const quietButtonClass =
  "md:pointer-fine:opacity-0 md:pointer-fine:group-hover:opacity-100 md:pointer-fine:focus-visible:opacity-100";

/** One end of a booking, such as a check-in; details are on the Bookings page. */
function BookingRow({ moment, href }: { moment: BookingMoment; href: string | null }) {
  const Icon = BOOKING_ICONS[moment.booking.type];
  return (
    <li className="flex gap-3.5 py-3 md:gap-3 md:py-2">
      <span aria-hidden className={markerClass}>
        <Icon size={18} />
      </span>
      <div className={rowTextClass}>
        <p className={titleClass}>{moment.label}</p>
        <p className={detailClass}>
          {moment.time && (
            <span className={timeClass}>
              {moment.time}
              <span className="md:hidden">, </span>
            </span>
          )}
          {href ? (
            <Link href={href} className={placeClass}>
              {moment.booking.title}
            </Link>
          ) : (
            <span className="md:col-start-2">{moment.booking.title}</span>
          )}
        </p>
      </div>
    </li>
  );
}

function ActivityRow({
  activity,
  number,
  currency,
  destination,
  skipNotes,
  comments,
  onEdit,
}: {
  activity: Activity;
  number: number;
  currency: string;
  destination: string | null;
  skipNotes: SkipNotes;
  comments?: CommentCounts;
  onEdit?: () => void;
}) {
  const type = activityType(activity);
  const note = type && skipNotes[type];
  const count = comments?.[activity.id];
  return (
    <li className="group relative flex gap-3.5 py-3 md:gap-3 md:py-2">
      <span aria-hidden className={markerClass}>
        {number}
      </span>
      <div className={`${rowTextClass} grid grid-cols-[minmax(0,1fr)_auto] gap-x-3`}>
        <p className={titleClass}>{activity.title}</p>
        <div className="col-start-1 min-w-0 md:contents">
          <p className={detailClass}>
            <span className={timeClass}>
              {activity.time ? formatTime(activity.time) : "Any time"}
            </span>
            {activity.locationName && (
              <>
                <span className="md:hidden">, </span>
                <a
                  href={mapsSearchUrl(activity.locationName, destination)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={placeClass}
                >
                  {activity.locationName}
                  <span className="sr-only"> (open in Google Maps)</span>
                </a>
              </>
            )}
          </p>
          {activity.description && <ActivityDescription text={activity.description} />}
          {note && (
            <p className="mt-1 flex items-start gap-1.5 text-sm md:col-start-2 md:text-stone-700">
              <Info size={14} aria-hidden className="mt-[3px] shrink-0" />
              <span className="min-w-0">{note.short}</span>
            </p>
          )}
        </div>
        {activity.cost !== null && activity.cost > 0 && (
          <p className="col-start-2 row-start-1 font-semibold tabular-nums leading-snug md:col-start-3">
            {formatCurrency(activity.cost, currency)}
          </p>
        )}
      </div>

      {(comments || onEdit) && (
        <div className="-mr-2 flex shrink-0 self-start md:-mr-1.5">
          {comments && (
            <CommentsButton
              target={{ activityId: activity.id }}
              title={activity.title}
              count={count}
              // One width with or without a count, so the costs line up.
              className={`${rowButtonClass} min-w-9 gap-1 px-2 md:min-w-11 ${
                count?.unread
                  ? "bg-(--dot) text-(--on-dot) hover:opacity-90 md:bg-(--day) md:text-page"
                  : `${plainButtonClass} ${count ? "" : quietButtonClass}`
              }`}
            />
          )}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit ${activity.title}`}
              className={`${rowButtonClass} w-9 md:w-8 ${plainButtonClass} ${quietButtonClass}`}
            >
              <Pencil size={16} aria-hidden />
            </button>
          )}
        </div>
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
        className={`mt-1 whitespace-pre-line text-sm leading-normal md:col-start-2 md:max-w-prose md:text-stone-700 ${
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
          className="py-1 text-sm font-semibold underline underline-offset-2 md:col-start-2 md:justify-self-start md:text-(--day)"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}
