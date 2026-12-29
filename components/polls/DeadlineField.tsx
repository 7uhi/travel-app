"use client";

import { useState } from "react";

import { Field, inputClass } from "@/components/ui/form";
import { localDay } from "@/lib/polls";

const DAY_MS = 86_400_000;

/** The day voting ends, named "closesOn". Only rendered in the browser, inside an open dialog. */
export function DeadlineField({ defaultDays = 3 }: { defaultDays?: number }) {
  const [now] = useState(() => Date.now());
  return (
    <Field label="Voting closes" hint="At the end of this day. Clear it for no deadline.">
      <input
        type="date"
        name="closesOn"
        min={localDay(new Date(now))}
        defaultValue={localDay(new Date(now + defaultDays * DAY_MS))}
        className={inputClass}
      />
    </Field>
  );
}
