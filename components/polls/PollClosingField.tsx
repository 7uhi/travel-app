"use client";

import { useState } from "react";

import { inputClass } from "@/components/ui/form";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { endOfLocalDay, localDay } from "@/lib/polls";
import type { PollClosing } from "@/types";

const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 3;

type When = PollClosing["when"];

const HINTS: Record<When, string> = {
  deadline: "At the end of this day.",
  allVoted: "As soon as everyone on the trip has voted.",
  manual: "When you or an editor closes it.",
};

/** How voting closes; read it back with readClosing. Rendered only inside an open dialog. */
export function PollClosingField({ initial = "deadline" }: { initial?: When }) {
  const [when, setWhen] = useState(initial);
  const [now] = useState(() => Date.now());
  return (
    <div>
      <SegmentedControl
        legend="Voting closes"
        showLegend
        options={[
          ["deadline", "On a day"],
          ["allVoted", "All voted"],
          ["manual", "By hand"],
        ]}
        value={when}
        onChange={setWhen}
      />
      <input type="hidden" name="closesWhen" value={when} />
      {when === "deadline" && (
        <input
          type="date"
          name="closesOn"
          aria-label="Closing day"
          required
          min={localDay(new Date(now))}
          defaultValue={localDay(new Date(now + DEFAULT_DAYS * DAY_MS))}
          className={`mt-2 ${inputClass}`}
        />
      )}
      <p className="mt-1.5 text-xs text-stone-600">{HINTS[when]}</p>
    </div>
  );
}

export function readClosing(form: FormData): PollClosing {
  const when = form.get("closesWhen") as When;
  if (when !== "deadline") return { when };
  return { when, closesAt: endOfLocalDay(String(form.get("closesOn") ?? "")) ?? "" };
}
