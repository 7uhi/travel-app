"use client";

import { useId, useState, useTransition } from "react";

import { useExchangeRate } from "@/components/expenses/useExchangeRate";
import { Dialog } from "@/components/ui/Dialog";
import {
  Field,
  FormError,
  MoneyInput,
  RequiredMark,
  fieldLabelClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui/form";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { ActionResult } from "@/lib/action-result";
import {
  amountInputProps,
  amountInputValue,
  convertCents,
  currencyUnitCents,
  describeRate,
  isWholeUnit,
  parseAmountInput,
} from "@/lib/currencies";
import { formatCents, formatMonthDay } from "@/lib/format";
import { isEqualSplit, prorate, splitEqual } from "@/lib/split";
import type {
  ExpenseCategory,
  ExpenseInput,
  ExpenseWithDetails,
  SplitInput,
} from "@/types";

const CATEGORY_OPTIONS: { value: ExpenseCategory; label: string }[] = [
  { value: "FOOD", label: "Food & drink" },
  { value: "TRANSPORT", label: "Transport" },
  { value: "LODGING", label: "Lodging" },
  { value: "ACTIVITY", label: "Activities" },
  { value: "SHOPPING", label: "Shopping" },
  { value: "OTHER", label: "Other" },
];

type Mode = "EQUAL" | "EXACT" | "PERCENT";

export interface Member {
  id: string;
  name: string;
}

interface InitialState {
  description: string;
  /** What it was paid in, as are the amounts below. */
  currency: string;
  amount: string;
  /** What that came to in the trip's currency, when it was paid in another. */
  tripAmount: string | null;
  date: string;
  category: ExpenseCategory;
  paidById: string;
  mode: Mode;
  excluded: Record<string, boolean>;
  exactAmounts: Record<string, string>;
}

/**
 * The split mode isn't stored, so infer it from the shares: an expense whose
 * shares differ by at most one unit (the rounding remainder of an equal
 * split — a cent, or a yen in JPY) reopens in EQUAL mode; anything else
 * reopens as exact amounts.
 */
function initialStateFrom(
  expense: ExpenseWithDetails,
  members: Member[],
  tripCurrency: string,
): InitialState {
  const { currency, amountCents } = expense.paid ?? {
    currency: tripCurrency,
    amountCents: expense.amountCents,
  };
  const shareOf = (split: ExpenseWithDetails["splits"][number]) =>
    split.paidCents ?? split.amountCents;
  const isEqual = isEqualSplit(expense.splits.map(shareOf), currencyUnitCents(currency));

  const participants = new Set(expense.splits.map((s) => s.userId));
  const excluded: Record<string, boolean> = {};
  for (const m of members) {
    if (!participants.has(m.id)) excluded[m.id] = true;
  }

  const exactAmounts: Record<string, string> = {};
  for (const s of expense.splits) {
    exactAmounts[s.userId] = amountInputValue(shareOf(s), currency);
  }

  return {
    description: expense.description,
    currency,
    amount: amountInputValue(amountCents, currency),
    tripAmount: expense.paid ? amountInputValue(expense.amountCents, tripCurrency) : null,
    date: expense.date.slice(0, 10),
    category: expense.category,
    paidById: expense.paidBy.id,
    mode: isEqual ? "EQUAL" : "EXACT",
    excluded,
    exactAmounts,
  };
}

/**
 * Shared add/edit expense dialog with equal / exact / percentage splits.
 *
 * An expense can be paid in any currency. Its split is entered in that one
 * too, and a second total says what it came to in the trip's: that day's rate
 * fills it in, and whoever has the card statement can type the real figure.
 */
export function ExpenseDialog({
  title,
  submitLabel,
  pendingLabel,
  currency: tripCurrency,
  members,
  currentUserId,
  expense,
  suggested,
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  pendingLabel: string;
  /** The trip's. */
  currency: string;
  members: Member[];
  currentUserId: string;
  /** When set, the form is prefilled from this expense (edit mode). */
  expense?: ExpenseWithDetails;
  /** Fills in part of a new expense, in the trip's currency; 0 leaves the amount empty. */
  suggested?: { description: string; amountCents: number; category: ExpenseCategory };
  onClose: () => void;
  onSubmit: (data: ExpenseInput) => Promise<ActionResult<unknown>>;
}) {
  const initial = expense ? initialStateFrom(expense, members, tripCurrency) : null;
  const amountId = useId();
  // What it was paid in: every amount below is in this one.
  const [currency, setCurrency] = useState(initial?.currency ?? tripCurrency);
  const unit = currencyUnitCents(currency);

  const [mode, setMode] = useState<Mode>(initial?.mode ?? "EQUAL");
  const [amount, setAmount] = useState(
    initial?.amount ??
      (suggested?.amountCents ? amountInputValue(suggested.amountCents, tripCurrency) : ""),
  );
  const [date, setDate] = useState(
    initial?.date ?? new Date().toISOString().slice(0, 10),
  );
  // Null follows the exchange rate.
  const [typedTotal, setTypedTotal] = useState(initial?.tripAmount ?? null);
  const [excluded, setExcluded] = useState<Record<string, boolean>>(
    initial?.excluded ?? {},
  );
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>(
    initial?.exactAmounts ?? {},
  );
  // Tax and tip are an input aid for EXACT mode: they're prorated onto the
  // item subtotals at submit time and never stored (edits reopen with the
  // prorated shares and empty tax/tip fields).
  const [tax, setTax] = useState("");
  const [tip, setTip] = useState("");
  // Tax always follows item subtotals (it accrues per item); tip is a group
  // choice, so the payer picks proportional vs even.
  const [tipMode, setTipMode] = useState<"BY_ITEMS" | "EVEN">("BY_ITEMS");
  const [percents, setPercents] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const amountCents = parseAmountInput(amount);
  const converted = currency !== tripCurrency;
  const exchange = useExchangeRate(currency, tripCurrency, date);
  const suggestedCents =
    exchange.status === "found" ? convertCents(amountCents, exchange.rate, tripCurrency) : 0;
  const tripTotal =
    typedTotal ?? (suggestedCents > 0 ? amountInputValue(suggestedCents, tripCurrency) : "");
  const tripAmountCents = parseAmountInput(tripTotal);

  function close() {
    if (pending) return;
    onClose();
  }

  function buildSplit(): SplitInput {
    if (mode === "EQUAL") {
      return {
        mode,
        participantIds: members.filter((m) => !excluded[m.id]).map((m) => m.id),
      };
    }
    if (mode === "EXACT") {
      const items = members
        .filter((m) => (exactAmounts[m.id] ?? "").trim() !== "")
        .map((m) => ({
          userId: m.id,
          amountCents: parseAmountInput(exactAmounts[m.id]),
        }))
        .filter((s) => s.amountCents > 0);
      if (extrasCents > 0) {
        const weights = items.map((s) => ({
          userId: s.userId,
          weightCents: s.amountCents,
        }));
        const taxShares =
          taxCents > 0 ? prorate(taxCents, weights, unit) : null;
        const tipShares =
          tipCents > 0
            ? tipMode === "EVEN"
              ? splitEqual(tipCents, items.map((s) => s.userId), unit)
              : prorate(tipCents, weights, unit)
            : null;
        return {
          mode,
          shares: items.map((s, i) => ({
            userId: s.userId,
            amountCents:
              s.amountCents +
              (taxShares?.[i].amountCents ?? 0) +
              (tipShares?.[i].amountCents ?? 0),
          })),
        };
      }
      return { mode, shares: items };
    }
    return {
      mode,
      shares: members
        .filter((m) => (percents[m.id] ?? "").trim() !== "")
        .map((m) => ({
          userId: m.id,
          percent: Number.parseFloat(percents[m.id]),
        })),
    };
  }

  function submit(formData: FormData) {
    startTransition(async () => {
      const result = await onSubmit({
        description: String(formData.get("description") ?? ""),
        amountCents,
        currency,
        tripAmountCents: converted ? tripAmountCents : null,
        category: String(formData.get("category") ?? "OTHER") as ExpenseCategory,
        date,
        paidById: String(formData.get("paidById") ?? currentUserId),
        split: buildSplit(),
      });

      if (!result.success) {
        setError(result.error);
        return;
      }
      onClose();
    });
  }

  const exactCents = members.map((m) => parseAmountInput(exactAmounts[m.id] ?? ""));
  const exactAssigned = exactCents.reduce((sum, cents) => sum + cents, 0);
  const percentTotal = members.reduce(
    (sum, m) => sum + (Number.parseFloat(percents[m.id]) || 0),
    0,
  );

  // Save stays disabled until the split reconciles with the total, so
  // mismatches surface as live feedback instead of a server error.
  const taxCents = parseAmountInput(tax);
  const tipCents = parseAmountInput(tip);
  const extrasCents = taxCents + tipCents;
  // A zero-decimal currency only takes whole numbers; "100.5" yen keeps
  // Save disabled with the reason shown, rather than failing on the server.
  const wholeUnits = [
    amountCents,
    ...(mode === "EXACT" ? [taxCents, tipCents, ...exactCents] : []),
  ].every((cents) => isWholeUnit(cents, currency));
  // In EXACT mode the per-person inputs are item subtotals; they must add up
  // to the total minus tax and tip.
  const itemTargetCents = amountCents - extrasCents;
  const exactBalanced = itemTargetCents > 0 && exactAssigned === itemTargetCents;
  const percentBalanced = Math.abs(percentTotal - 100) <= 0.01;
  const totalReady =
    !converted || (tripAmountCents > 0 && isWholeUnit(tripAmountCents, tripCurrency));
  const splitReady =
    wholeUnits &&
    totalReady &&
    (mode === "EQUAL"
      ? members.some((m) => !excluded[m.id])
      : mode === "EXACT"
        ? exactBalanced
        : percentBalanced);
  const fmtPercent = (n: number) => String(Math.round(n * 100) / 100);

  return (
    <Dialog open onClose={close} title={title} size="lg">
      <form action={submit} className="space-y-4">
        <Field label="Description" required>
          <input
            name="description"
            required
            placeholder="Dinner"
            defaultValue={initial?.description ?? suggested?.description}
            className={inputClass}
            data-autofocus
          />
        </Field>

        <div className="field-row">
          {/* Rows of their own on phones, to fit a large number and its currency. */}
          <div className="min-w-0 max-sm:col-span-full">
            <label htmlFor={amountId} className={fieldLabelClass}>
              Amount
              <RequiredMark />
            </label>
            <MoneyInput
              id={amountId}
              currency={currency}
              onCurrencyChange={(next) => {
                setCurrency(next);
                setTypedTotal(null);
              }}
              name="amount"
              min={unit / 100}
              required
              placeholder={unit === 1 ? "0.00" : "0"}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setTypedTotal(null);
              }}
            />
          </div>
          <div className="min-w-0 max-sm:col-span-full">
            <Field label="Date" required>
              <input
                name="date"
                type="date"
                required
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setTypedTotal(null);
                }}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        {converted && (
          <Field
            label={`Total in ${tripCurrency}`}
            required
            hint={
              exchange.status === "found"
                ? `${describeRate(currency, tripCurrency, exchange.rate)} on ${formatMonthDay(exchange.day)}. If your card charged something else, type that.`
                : exchange.status === "loading"
                  ? "Getting the exchange rate…"
                  : `Couldn't get the exchange rate. Type what it came to in ${tripCurrency}.`
            }
          >
            <MoneyInput
              currency={tripCurrency}
              min={currencyUnitCents(tripCurrency) / 100}
              required
              value={tripTotal}
              onChange={(e) => setTypedTotal(e.target.value)}
            />
          </Field>
        )}

        <div className="field-row">
          <Field label="Category">
            <select
              name="category"
              defaultValue={initial?.category ?? suggested?.category}
              className={inputClass}
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Paid by">
            <select
              name="paidById"
              defaultValue={initial?.paidById ?? currentUserId}
              className={inputClass}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === currentUserId ? `${m.name} (you)` : m.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <SegmentedControl
          legend="Split"
          showLegend
          options={[
            ["EQUAL", "Equally"],
            ["EXACT", "Exact amounts"],
            ["PERCENT", "Percentages"],
          ]}
          value={mode}
          onChange={setMode}
          size="sm"
        />

        {mode === "EXACT" && (
          <div className="field-row">
            <Field label="Tax">
              <MoneyInput
                currency={currency}
                min="0"
                placeholder={unit === 1 ? "0.00" : "0"}
                value={tax}
                onChange={(e) => setTax(e.target.value)}
              />
            </Field>
            <div>
              <Field label="Tip">
                <MoneyInput
                  currency={currency}
                  min="0"
                  placeholder={unit === 1 ? "0.00" : "0"}
                  value={tip}
                  onChange={(e) => setTip(e.target.value)}
                />
              </Field>
              <SegmentedControl
                legend="How to split the tip"
                options={[
                  ["BY_ITEMS", "By items"],
                  ["EVEN", "Evenly"],
                ]}
                value={tipMode}
                onChange={setTipMode}
                size="sm"
                className="mt-1.5"
              />
            </div>
          </div>
        )}

        <div className="space-y-2 rounded-xl border border-stone-200 p-3">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 text-sm">
              {mode === "EQUAL" ? (
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={!excluded[m.id]}
                    onChange={(e) =>
                      setExcluded((prev) => ({
                        ...prev,
                        [m.id]: !e.target.checked,
                      }))
                    }
                    className="h-4 w-4 shrink-0 accent-brand"
                  />
                  <span className="min-w-0">{m.name}</span>
                </label>
              ) : (
                <>
                  <span className="min-w-0 flex-1">{m.name}</span>
                  <input
                    {...(mode === "EXACT"
                      ? amountInputProps(currency)
                      : { type: "number", step: "0.1", inputMode: "decimal" })}
                    min="0"
                    placeholder={mode === "EXACT" && unit === 1 ? "0.00" : "0"}
                    aria-label={
                      mode === "EXACT"
                        ? `${m.name}'s amount in ${currency}`
                        : `${m.name}'s percentage`
                    }
                    value={
                      mode === "EXACT"
                        ? (exactAmounts[m.id] ?? "")
                        : (percents[m.id] ?? "")
                    }
                    onChange={(e) =>
                      mode === "EXACT"
                        ? setExactAmounts((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        : setPercents((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                    }
                    className="w-24 shrink-0 rounded-lg border border-stone-300 px-2 py-1 text-right text-base outline-none sm:text-sm focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/30"
                  />
                  <span aria-hidden className="w-4 shrink-0 text-xs text-stone-600">
                    {mode === "PERCENT" ? "%" : ""}
                  </span>
                </>
              )}
            </div>
          ))}

          {/* A live region, so the running total is read out as shares
              change: it's what says why Save is still disabled. */}
          <div role="status">
            {mode === "EQUAL" && (
              <p className="pt-1 text-xs text-stone-600">
                {(() => {
                  const ids = members.filter((m) => !excluded[m.id]).map((m) => m.id);
                  const people = `${ids.length} ${ids.length === 1 ? "person" : "people"}`;
                  if (ids.length === 0 || amountCents <= 0 || !wholeUnits) {
                    return `${people} selected`;
                  }
                  const shares = splitEqual(amountCents, ids, unit).map(
                    (s) => s.amountCents,
                  );
                  const low = Math.min(...shares);
                  const high = Math.max(...shares);
                  return `${formatCents(low, currency)}${high > low ? `–${formatCents(high, currency)}` : ""} each · ${people}`;
                })()}
              </p>
            )}
            {mode === "EXACT" &&
              (extrasCents > 0 && itemTargetCents <= 0 ? (
                <p className="pt-1 text-xs text-red-600">
                  Tax + tip can&apos;t reach or exceed the expense total.
                </p>
              ) : (
                <p
                  className={`pt-1 text-xs ${
                    exactBalanced
                      ? "text-brand"
                      : exactAssigned > itemTargetCents
                        ? "text-red-600"
                        : "text-stone-600"
                  }`}
                >
                  {extrasCents > 0 ? "Items assigned" : "Assigned"}{" "}
                  {formatCents(exactAssigned, currency)} of{" "}
                  {formatCents(itemTargetCents, currency)}
                  {exactAssigned > itemTargetCents
                    ? ` · ${formatCents(exactAssigned - itemTargetCents, currency)} over`
                    : !exactBalanced && itemTargetCents > 0
                      ? ` · ${formatCents(itemTargetCents - exactAssigned, currency)} left`
                      : extrasCents > 0
                        ? ` · ${
                            taxCents > 0 && tipCents > 0
                              ? tipMode === "EVEN"
                                ? "tax by items, tip split evenly"
                                : "tax & tip added by items"
                              : tipCents > 0
                                ? tipMode === "EVEN"
                                  ? "tip split evenly"
                                  : "tip added by items"
                                : "tax added by items"
                          }`
                        : ""}
                </p>
              ))}
            {mode === "PERCENT" && (
              <p
                className={`pt-1 text-xs ${
                  percentBalanced
                    ? "text-brand"
                    : percentTotal > 100
                      ? "text-red-600"
                      : "text-stone-600"
                }`}
              >
                Total {fmtPercent(percentTotal)}% of 100%
                {percentBalanced
                  ? ""
                  : percentTotal > 100
                    ? ` · ${fmtPercent(percentTotal - 100)}% over`
                    : ` · ${fmtPercent(100 - percentTotal)}% left`}
              </p>
            )}
          </div>
        </div>

        {!wholeUnits && (
          <p role="alert" className="text-sm text-red-700">
            {currency} has no decimal places — enter whole numbers.
          </p>
        )}
        <FormError message={error} />

        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button type="button" onClick={close} className={secondaryButtonClass}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending || !splitReady}
            className={primaryButtonClass}
          >
            {pending ? pendingLabel : submitLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
