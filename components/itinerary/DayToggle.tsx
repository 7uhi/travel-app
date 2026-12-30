"use client";

import { ChevronDown, ChevronsDownUp, ChevronsUpDown } from "lucide-react";

import { closeDays, useDaysClosed } from "@/lib/closed-days";

/**
 * Opens and closes a day of the plan on computers; a phone shows a single day.
 * It lies over the date, and over the whole line while the day is closed.
 */
export function DayToggle({
  label,
  closed,
  controls,
  onToggle,
}: {
  label: string;
  closed: boolean;
  /** The id of what it hides. */
  controls: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!closed}
      aria-controls={controls}
      aria-label={label}
      className={`absolute inset-y-0 left-0 hidden rounded-2xl transition-colors hover:bg-black/10 focus-visible:outline-2 focus-visible:-outline-offset-4 md:block ${
        closed ? "w-full focus-visible:outline-ink" : "w-36 focus-visible:outline-page"
      }`}
    >
      <ChevronDown
        size={18}
        aria-hidden
        className={`absolute left-[7.25rem] top-3 text-page transition-transform ${closed ? "-rotate-90" : ""}`}
      />
    </button>
  );
}

/** Closes every day of the plan at once, or opens them again. */
export function AllDaysToggle({ dayIds }: { dayIds: string[] }) {
  const closed = useDaysClosed(dayIds);
  const Icon = closed ? ChevronsUpDown : ChevronsDownUp;
  return (
    <button
      type="button"
      onClick={() => closeDays(dayIds, !closed)}
      className="hidden min-h-11 items-center gap-2 rounded-full bg-stone-100 px-5 text-sm font-semibold transition-colors hover:bg-stone-200 md:flex"
    >
      <Icon size={17} aria-hidden />
      <span>
        {closed ? "Open all" : "Close all"}
        <span className="sr-only"> days</span>
      </span>
    </button>
  );
}
