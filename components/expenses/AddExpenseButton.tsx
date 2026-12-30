"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { createExpense } from "@/actions/expense";
import { ExpenseDialog, type Member } from "@/components/expenses/ExpenseDialog";
import type { ExpenseInput } from "@/types";

/** Opens the shared expense dialog in "add" mode. */
export function AddExpenseButton({
  tripId,
  currency,
  members,
  currentUserId,
}: {
  tripId: string;
  currency: string;
  members: Member[];
  currentUserId: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  async function handleSubmit(data: ExpenseInput) {
    const result = await createExpense(tripId, data);
    if (result.success) router.refresh();
    return result;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-ink-soft"
      >
        <Plus size={16} />
        Add expense
      </button>

      {open && (
        <ExpenseDialog
          title="Add expense"
          submitLabel="Add expense"
          pendingLabel="Adding…"
          currency={currency}
          members={members}
          currentUserId={currentUserId}
          onClose={() => setOpen(false)}
          onSubmit={handleSubmit}
        />
      )}
    </>
  );
}
