import { CalendarPlus } from "lucide-react";

import { AllDaysToggle } from "@/components/itinerary/DayToggle";
import { PlanSwitch } from "@/components/trip/PlanSwitch";

/** The line above the plan: list or map on the left; closing all days and the calendar on the right. */
export function PlanToolbar({
  tripId,
  view,
  hasMap,
  filledDayIds = [],
}: {
  tripId: string;
  view: "list" | "map";
  hasMap: boolean;
  /** The days in the list that have something on them. */
  filledDayIds?: string[];
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {hasMap && <PlanSwitch tripId={tripId} view={view} />}
      <div className="ml-auto flex gap-2">
        {filledDayIds.length > 1 && <AllDaysToggle dayIds={filledDayIds} />}
        {/* A plain link: <Link> would prefetch the file. */}
        <a
          href={`/trips/${tripId}/calendar`}
          className="flex min-h-11 items-center gap-2 rounded-full bg-stone-100 px-4 text-sm font-semibold transition-colors hover:bg-stone-200 md:px-5"
        >
          <CalendarPlus size={17} aria-hidden />
          Add to calendar
        </a>
      </div>
    </div>
  );
}
