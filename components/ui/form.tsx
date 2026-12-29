/** Shared form building blocks so every dialog labels and reports errors the same way. */

import { amountInputProps, currencySymbol } from "@/lib/currencies";

export const inputClass =
  "block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base outline-none sm:min-h-10 sm:text-sm [&:is(select)]:h-11 sm:[&:is(select)]:h-10 transition-colors focus:border-pine focus-visible:ring-2 focus-visible:ring-pine/30";

export const fieldLabelClass =
  "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-600";

export const primaryButtonClass =
  "rounded-full bg-pine px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-pine-dark disabled:opacity-60";

export const secondaryButtonClass =
  "rounded-full px-4 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-ink";

/** A number input that shows the currency's symbol ("$", "A$", "CHF") inside the box. */
export function MoneyInput({
  currency,
  ...props
}: { currency: string } & Omit<
  React.ComponentProps<"input">,
  "type" | "className"
>) {
  return (
    <span className="flex min-h-11 w-full min-w-0 items-center rounded-xl border border-stone-300 bg-white transition-colors focus-within:border-pine has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-pine/30 sm:min-h-10">
      <span className="shrink-0 pl-3 text-base text-stone-500 sm:text-sm">
        {currencySymbol(currency)}
      </span>
      <input
        {...amountInputProps(currency)}
        {...props}
        className="min-w-0 flex-1 self-stretch rounded-r-xl bg-transparent py-2 pl-1.5 pr-3 text-base outline-none sm:text-sm"
      />
    </span>
  );
}

export function RequiredMark() {
  return (
    <span aria-hidden className="ml-0.5 text-red-700">
      *
    </span>
  );
}

/**
 * A labeled control. In a form that mixes required and optional fields, pass
 * `required` on the required ones: they get an asterisk and optional fields
 * stay unmarked. The asterisk is decorative, since the control's own
 * `required` attribute is what assistive technology reads.
 */
export function Field({
  label,
  required = false,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className={fieldLabelClass}>
        {label}
        {required && <RequiredMark />}
      </span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-stone-600">{hint}</span>}
    </label>
  );
}

/**
 * An error that assistive technology announces as soon as it appears: an
 * inserted role="alert" is read out, so it renders nothing until there's a
 * message rather than sitting on the page as an empty alert. `className` is
 * for spacing outside a `space-y` form.
 */
export function FormError({
  message,
  className = "",
}: {
  message: string | null;
  className?: string;
}) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className={`rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ${className}`}
    >
      {message}
    </p>
  );
}
