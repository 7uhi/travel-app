import { CalendarPlus } from "lucide-react";

import { PlanSwitch } from "@/components/trip/PlanSwitch";

/** The line above the plan: list or map on the left, the calendar download on the right. */
export function PlanToolbar({
  tripId,
  view,
  hasMap,
}: {
  tripId: string;
  view: "list" | "map";
  hasMap: boolean;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {hasMap && <PlanSwitch tripId={tripId} view={view} />}
      {/* A plain link: <Link> would prefetch the file. */}
      <a
        href={`/trips/${tripId}/calendar`}
        className="ml-auto flex min-h-11 items-center gap-2 rounded-full bg-stone-100 px-4 text-sm font-semibold transition-colors hover:bg-stone-200 md:px-5"
      >
        <CalendarPlus size={17} aria-hidden />
        Add to calendar
      </a>
    </div>
  );
}
