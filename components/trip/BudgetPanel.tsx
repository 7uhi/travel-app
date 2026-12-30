import { EditBudgetButton } from "@/components/EditBudgetButton";
import { formatCurrency } from "@/lib/format";
import type { TripHeaderData } from "@/types";

/** Mixed rather than see-through, to look the same on the panel and on the bar. */
const PLANNED = "bg-[color-mix(in_srgb,var(--color-brand)_60%,var(--color-stone-100))]";
const PLANNED_OVER = "bg-[color-mix(in_srgb,var(--color-red-600)_60%,var(--color-stone-100))]";

/**
 * What the trip is planned to cost and what has been spent, side by side
 * against the group's budget. The two overlap (a dinner is first planned, then
 * paid for), so they're never added up: each is measured on its own, and the
 * larger one says how the budget is doing.
 */
export function BudgetPanel({ trip }: { trip: TripHeaderData }) {
  const planned = trip.plannedCost;
  const spent = (trip.spentCents ?? 0) / 100;
  const budget = trip.totalBudget;
  const larger = Math.max(planned, spent);
  const money = (value: number) => formatCurrency(value, trip.currency);
  const share = (value: number) => (budget ? Math.round((value / budget) * 100) : 0);
  const over = share(larger) - 100;
  const label = spent > planned ? "Spent" : "Planned";
  const notes = [
    trip.memberCount > 1 && larger > 0 && `comes to ${money(larger / trip.memberCount)} each`,
    over > 0 && `is ${over}% over budget`,
  ].filter(Boolean);
  const plannedColor = share(planned) > 100 ? PLANNED_OVER : PLANNED;
  const spentColor = share(spent) > 100 ? "bg-red-600" : "bg-brand";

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
      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2 sm:gap-x-8">
        <Figure label="Planned" value={money(planned)} dot={plannedColor} />
        <Figure label="Spent" value={money(spent)} dot={spentColor} />
        {budget !== null && <Figure label="Budget" value={money(budget)} />}
      </dl>
      {budget !== null && budget > 0 && (
        <div aria-hidden className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-stone-200">
          <Bar percent={share(planned)} color={plannedColor} />
          <Bar percent={share(spent)} color={spentColor} />
        </div>
      )}
      {notes.length > 0 && (
        <p className="mt-2 text-sm text-stone-600">{`${label} ${notes.join(" and ")}`}</p>
      )}
    </section>
  );
}

/** One of the figures; the dot is its color on the bar. */
function Figure({ label, value, dot }: { label: string; value: string; dot?: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-sm text-stone-600">
        {dot && <span aria-hidden className={`size-2.5 rounded-full ${dot}`} />}
        {label}
      </dt>
      <dd className="font-display text-lg font-bold tabular-nums sm:text-2xl">{value}</dd>
    </div>
  );
}

/** Both bars start at zero, the solid one on top. */
function Bar({ percent, color }: { percent: number; color: string }) {
  return (
    <div
      className={`absolute inset-y-0 left-0 rounded-full ${color}`}
      style={{ width: `${Math.min(percent, 100)}%` }}
    />
  );
}
