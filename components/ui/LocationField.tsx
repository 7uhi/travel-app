"use client";

import { useEffect, useId, useRef, useState } from "react";

import { fieldLabelClass, inputClass } from "@/components/ui/form";
import type { PlaceSuggestion } from "@/types";

const DEBOUNCE_MS = 300;
/** Matches MIN_PLACE_QUERY in lib/places.ts, which is server code. */
const MIN_QUERY = 3;

/**
 * The "Location" text box, with place suggestions while typing when `suggest`
 * is on. Suggestions only fill the box in: any text can be saved, and if the
 * lookup fails the box works as usual.
 *
 * The list opens above the box, where neither the dialog's edge nor a phone's
 * keyboard covers it.
 */
export function LocationField({
  defaultValue,
  maxLength,
  destination,
  suggest,
}: {
  defaultValue: string;
  maxLength: number;
  /** Places near the trip's destination come first. */
  destination: string | null;
  suggest: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const pending = useRef<{ timer: number; request: AbortController } | null>(null);
  const id = useId();
  const listId = `${id}-list`;
  const open = suggestions.length > 0;

  function cancel() {
    if (!pending.current) return;
    window.clearTimeout(pending.current.timer);
    pending.current.request.abort();
    pending.current = null;
  }
  useEffect(() => cancel, []);

  function close() {
    cancel();
    setSuggestions([]);
    setActive(-1);
  }

  function handleChange(text: string) {
    setValue(text);
    setActive(-1);
    cancel();
    if (!suggest) return;
    if (text.trim().length < MIN_QUERY) {
      setSuggestions([]);
      return;
    }
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      const found = await fetchSuggestions(text, destination, request.signal);
      if (request.signal.aborted) return;
      setSuggestions(found);
      setActive(-1);
    }, DEBOUNCE_MS);
    pending.current = { timer, request };
  }

  function pick(suggestion: PlaceSuggestion) {
    setValue(suggestion.value);
    close();
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    // Enter and Escape may belong to a keyboard that is composing a character.
    if (!open || event.nativeEvent.isComposing) return;
    const count = suggestions.length;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((active + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(active <= 0 ? count - 1 : active - 1);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      pick(suggestions[active]);
    } else if (event.key === "Escape") {
      // Closes the list, not the dialog around it.
      event.preventDefault();
      close();
    }
  }

  return (
    <div>
      <label htmlFor={id} className={fieldLabelClass}>
        Location
      </label>
      <div className="relative">
        <input
          id={id}
          name="locationName"
          maxLength={maxLength}
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          placeholder="Place or address"
          className={inputClass}
          {...(suggest && {
            role: "combobox",
            autoComplete: "off",
            "aria-autocomplete": "list" as const,
            "aria-expanded": open,
            "aria-controls": open ? listId : undefined,
            "aria-activedescendant":
              active >= 0 ? `${listId}-${active}` : undefined,
            onKeyDown: handleKeyDown,
            onBlur: close,
          })}
        />
        {open && (
          <div
            // Keeps focus in the box, so a press here doesn't close the list first.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 bottom-full z-10 mb-1 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-lg"
          >
            <ul id={listId} role="listbox" aria-label="Suggested places" className="py-1">
              {suggestions.map((suggestion, index) => (
                <li
                  key={`${suggestion.title}\n${suggestion.detail}`}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onClick={() => pick(suggestion)}
                  className={`cursor-pointer px-3 py-1.5 hover:bg-stone-100 ${
                    index === active ? "bg-stone-100" : ""
                  }`}
                >
                  <span className="block truncate text-sm">{suggestion.title}</span>
                  {suggestion.detail && (
                    <span className="block truncate text-xs text-stone-500">
                      {suggestion.detail}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {/* Geoapify's free plan and OpenStreetMap's license ask for these links. */}
            <p className="border-t border-stone-100 px-3 py-1.5 text-[11px] text-stone-500">
              Powered by <CreditLink href="https://www.geoapify.com/">Geoapify</CreditLink>
              {" · © "}
              <CreditLink href="https://www.openstreetmap.org/copyright">OpenStreetMap</CreditLink>
            </p>
          </div>
        )}
      </div>
      <span role="status" className="sr-only">
        {open &&
          `${suggestions.length} suggested ${suggestions.length === 1 ? "place" : "places"}`}
      </span>
    </div>
  );
}

function CreditLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      // Tabbing out of the box closes the list, so the links can't be tab stops.
      tabIndex={-1}
      className="underline hover:text-ink"
    >
      {children}
    </a>
  );
}

async function fetchSuggestions(
  text: string,
  destination: string | null,
  signal: AbortSignal,
): Promise<PlaceSuggestion[]> {
  try {
    const response = await fetch("/api/places", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, destination }),
      signal,
    });
    if (!response.ok) return [];
    const body: { suggestions: PlaceSuggestion[] } = await response.json();
    return body.suggestions;
  } catch {
    return [];
  }
}
