import { EditBudgetButton } from "@/components/EditBudgetButton";
import { formatCurrency } from "@/lib/format";
import { tripStatus } from "@/lib/trip-status";
import type { TripHeaderData } from "@/types";

/**
 * What the plan costs against the group's budget. Leads with the planned
 * costs before the trip and with actual spending once it's underway, or when
 * spending is the only figure there is.
 */
export function BudgetPanel({ trip }: { trip: TripHeaderData }) {
  const planned = trip.plannedCost;
  const spent = trip.spentCents === null ? null : trip.spentCents / 100;
  const status = tripStatus(trip.startDate, trip.endDate);
  const showSpent =
    spent !== null &&
    (status === "ongoing" || status === "past" || (spent > 0 && planned === 0));
  const amount = showSpent ? spent : planned;
  const verb = showSpent ? "spent" : "planned";
  const money = (value: number) => formatCurrency(value, trip.currency);
  const other = showSpent
    ? planned > 0 && `${money(planned)} planned`
    : spent !== null && spent > 0 && `${money(spent)} spent so far`;
  const budget = trip.totalBudget;
  const pct = budget ? Math.round((amount / budget) * 100) : null;
  const notes = [
    pct !== null && pct > 100 && `${pct - 100}% over budget`,
    trip.memberCount > 1 && amount > 0 && `${money(amount / trip.memberCount)} each`,
    other,
  ].filter(Boolean);

  return (
    <section aria-labelledby="budget-heading" className="rounded-2xl bg-stone-100 p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="budget-heading" className="font-semibold">
          Budget
        </h2>
        {trip.role === "OWNER" && (
          <EditBudgetButton tripId={trip.id} totalBudget={budget} currency={trip.currency} />
        )}
      </div>
      <p className="mt-1">
        <span className="font-display text-2xl font-bold">{money(amount)}</span>{" "}
        {budget === null ? verb : `${verb} of ${money(budget)}`}
      </p>
      {pct !== null && (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200">
          <div
            className={`h-full rounded-full ${pct > 100 ? "bg-red-600" : "bg-brand"}`}
            style={{ width: `${Math.min(pct, 100)}%` }}
          />
        </div>
      )}
      {notes.length > 0 && <p className="mt-2 text-sm text-stone-600">{notes.join(", ")}</p>}
    </section>
  );
}
