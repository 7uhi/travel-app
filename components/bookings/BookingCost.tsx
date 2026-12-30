"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Receipt } from "lucide-react";

import { createExpense } from "@/actions/expense";
import { ExpenseDialog, type Member } from "@/components/expenses/ExpenseDialog";
import { currencyUnitCents } from "@/lib/currencies";
import { formatCents, formatCurrency } from "@/lib/format";
import type { Booking, BookingType, ExpenseCategory } from "@/types";

const EXPENSE_CATEGORY: Record<BookingType, ExpenseCategory> = {
  FLIGHT: "TRANSPORT",
  TRAIN: "TRANSPORT",
  STAY: "LODGING",
  CAR: "TRANSPORT",
  FOOD: "FOOD",
  OTHER: "OTHER",
};

/** What a booking costs, and its way into Expenses once someone has paid. */
export function BookingCost({
  booking,
  currency,
  members,
  currentUserId,
  canEdit,
  readOnly,
}: {
  booking: Booking;
  currency: string;
  members: Member[];
  currentUserId: string | null;
  canEdit: boolean;
  /** Without internet, when Expenses can't be opened either. */
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { cost, expenseCents } = booking;
  const costCents = cost === null ? null : Math.round(cost * 100);
  const canLog = canEdit && !booking.isPrivate && expenseCents === null && currentUserId;
  const inExpenses =
    expenseCents === costCents || expenseCents === null
      ? "In Expenses"
      : `${formatCents(expenseCents, currency)} in Expenses`;
  if (costCents === null && expenseCents === null && !canLog) return null;

  // Costs are estimates and can have cents in any currency; expenses can't.
  const unit = currencyUnitCents(currency);
  const amountCents = Math.round((costCents ?? 0) / unit) * unit;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
      {cost !== null && (
        <span>
          <span className="text-stone-600">Cost</span>{" "}
          <span className="font-medium tabular-nums">{formatCurrency(cost, currency)}</span>
        </span>
      )}
      {expenseCents !== null && readOnly && <span className="text-stone-600">{inExpenses}</span>}
      {expenseCents !== null && !readOnly && (
        <Link
          href={`/trips/${booking.tripId}/expenses`}
          className="py-1 text-brand underline-offset-2 hover:underline"
        >
          {inExpenses}
        </Link>
      )}
      {canLog && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Add to Expenses: ${booking.title}`}
          className="-mx-2 flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-brand-dark transition-colors hover:bg-brand-soft"
        >
          <Receipt size={12} aria-hidden />
          Add to Expenses
        </button>
      )}
      {open && currentUserId && (
        <ExpenseDialog
          title="Add to Expenses"
          submitLabel="Add expense"
          pendingLabel="Adding…"
          currency={currency}
          members={members}
          currentUserId={currentUserId}
          suggested={{
            description: booking.title,
            amountCents,
            category: EXPENSE_CATEGORY[booking.type],
          }}
          onClose={() => setOpen(false)}
          onSubmit={async (data) => {
            const result = await createExpense(booking.tripId, { ...data, bookingId: booking.id });
            if (result.success) router.refresh();
            return result;
          }}
        />
      )}
    </div>
  );
}
