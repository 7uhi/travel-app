"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Whether someone closed a day, remembered in their browser. */
export function useClosedDay(dayId: string): [boolean, () => void] {
  const key = `day-closed:${dayId}`;
  const [closed, setClosed] = useState(false);

  // Not while rendering: the server can't know, and the two have to match.
  useEffect(() => {
    try {
      setClosed(localStorage.getItem(key) === "1");
    } catch {
      // Storage is blocked; days start open.
    }
  }, [key]);

  function toggle() {
    setClosed(!closed);
    try {
      if (closed) localStorage.removeItem(key);
      else localStorage.setItem(key, "1");
    } catch {
      // It still closes, until the page is left.
    }
  }
  return [closed, toggle];
}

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
