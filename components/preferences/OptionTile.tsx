"use client";

import { useId } from "react";
import { Check } from "lucide-react";

/**
 * A large tappable answer tile in the preference deck. Sized for thumbs on a
 * phone, since the deck is the first thing a member sees after joining.
 *
 * A button carrying radio or checkbox semantics, so screen readers announce
 * "checked" and the group's position rather than a pressed toggle. Its name
 * is just the label; the description is announced as a description, so
 * moving through a group doesn't read every tile's full sentence first.
 */
export function OptionTile({
  role,
  emoji,
  label,
  description,
  note,
  compact = false,
  checked,
  tabIndex,
  onFocus,
  onClick,
}: {
  role: "radio" | "checkbox";
  emoji: string;
  label: string;
  description?: string;
  /** A short status line, e.g. where an interest is already listed. */
  note?: string;
  /**
   * Emoji beside the label in a short row, for label-only options. Still at
   * least 52px tall, well over the 44px thumb target.
   */
  compact?: boolean;
  checked: boolean;
  /** Set by a radio group's roving tabindex; checkboxes stay in Tab order. */
  tabIndex?: number;
  onFocus?: () => void;
  onClick: () => void;
}) {
  const labelId = useId();
  const descriptionId = useId();
  const secondary = description ?? note;

  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={secondary ? descriptionId : undefined}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onClick={onClick}
      className={`flex w-full rounded-2xl border text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-cream ${
        compact
          ? "min-h-13 flex-row items-center gap-3 px-3.5 py-2.5"
          : "flex-col items-start gap-1 p-4"
      } ${
        checked
          ? "border-pine bg-pine-soft"
          : "border-stone-200 bg-white hover:border-pine/40"
      }`}
    >
      {/* Colour alone isn't a selected state: a check badge on the emoji
          carries it too, without taking width from the label. */}
      <span
        aria-hidden
        className={`relative shrink-0 ${compact ? "text-xl" : "text-2xl"}`}
      >
        {emoji}
        {checked && (
          <span className="absolute -right-1.5 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-pine text-white ring-2 ring-pine-soft">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={compact ? "min-w-0" : "contents"}>
        <span id={labelId} className="block text-sm font-medium text-ink">
          {label}
        </span>
        {secondary && (
          <span
            id={descriptionId}
            className={`block text-xs leading-relaxed ${
              description ? "text-stone-600" : "text-stone-500"
            }`}
          >
            {secondary}
          </span>
        )}
      </span>
    </button>
  );
}
