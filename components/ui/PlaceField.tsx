"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { usePlaceSuggestions } from "@/components/PlaceSuggestions";
import { fieldLabelClass, inputClass, RequiredMark } from "@/components/ui/form";
import type { PlaceKind, PlaceSuggestion } from "@/types";

const DEBOUNCE_MS = 300;
/** Matches MIN_PLACE_QUERY in lib/places.ts, which is server code. */
const MIN_QUERY = 3;

/** Space kept between the field or its list and the edge of what's visible. */
const MARGIN = 8;
/** A visible page this much shorter than the whole one has a keyboard over it. */
const KEYBOARD_MIN = 100;

/** Names the hidden field with the spot of a picked place. */
const spotName = (name: string) => `${name}Spot`;

/** Where the place in a PlaceField is, or null unless it was just picked. */
export function pickedSpot(form: FormData, name: string): [number, number] | null {
  const spot = form.get(spotName(name));
  return spot ? JSON.parse(String(spot)) : null;
}

/**
 * A text box for a place, with suggestions while typing when the server offers
 * them. Suggestions only fill the box in: any text can be saved, and if the
 * lookup fails the box works as usual.
 *
 * The list hangs from the box, and the dialog around it scrolls to show it.
 * Don't place it by screen coordinates: with the keyboard up, iPhones draw
 * such a list away from the box.
 */
export function PlaceField({
  kind,
  label,
  name,
  placeholder,
  defaultValue = "",
  maxLength,
  required = false,
  destination = null,
  onChange,
}: {
  /** "destination" offers cities, regions, and countries; "location" anything. */
  kind: PlaceKind;
  label: string;
  name: string;
  placeholder: string;
  defaultValue?: string;
  maxLength: number;
  required?: boolean;
  /** For locations: places near the trip's destination come first. */
  destination?: string | null;
  /** The text, and the suggestion it came from if one was just picked. */
  onChange?: (value: string, picked: PlaceSuggestion | null) => void;
}) {
  const suggest = usePlaceSuggestions();
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [spot, setSpot] = useState<PlaceSuggestion["position"]>();
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [searching, setSearching] = useState(false);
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

  useLayoutEffect(() => {
    if (!open) return;

    function reveal() {
      const dialog = field.current?.closest("dialog");
      if (!dialog || !field.current || !list.current || !spacer.current) return;
      const frame = dialog.getBoundingClientRect();
      const listBottom = list.current.getBoundingClientRect().bottom;
      // The part of the page that a phone's keyboard leaves visible.
      const view = window.visualViewport;
      const viewTop = view?.offsetTop ?? 0;
      const viewHeight = view?.height ?? window.innerHeight;
      const keyboardUp =
        document.documentElement.clientHeight - viewHeight * (view?.scale ?? 1) > KEYBOARD_MIN;

      // As far as the dialog can scroll with the field's label still showing.
      const most =
        field.current.getBoundingClientRect().top - Math.max(frame.top, viewTop) - MARGIN;
      const hidden = listBottom + MARGIN - Math.min(frame.bottom, viewTop + viewHeight);
      // Phones differ in how much their keyboard's toolbar covers, so make all the room there is.
      const distance = keyboardUp ? most : Math.min(hidden, most);
      if (distance <= 0) return;

      // Lets the dialog scroll that far even when its form is too short to.
      spacer.current.style.height = `${Math.max(0, frame.bottom + distance - listBottom)}px`;
      dialog.scrollTop += distance;
    }
    reveal();

    // The keyboard can come up after the list does.
    const view = window.visualViewport;
    view?.addEventListener("resize", reveal);
    return () => view?.removeEventListener("resize", reveal);
  }, [open, suggestions]);

  function close() {
    cancel();
    setSearching(false);
    setSuggestions([]);
    setActive(-1);
  }

  function handleChange(text: string) {
    setValue(text);
    onChange?.(text, null);
    setSpot(undefined);
    setActive(-1);
    cancel();
    if (!suggest) return;
    const longEnough = text.trim().length >= MIN_QUERY;
    setSearching(longEnough);
    if (!longEnough) {
      setSuggestions([]);
      return;
    }
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      const found = await fetchSuggestions(
        { kind, text, destination },
        request.signal,
      );
      if (request.signal.aborted) return;
      setSearching(false);
      setSuggestions(found);
      setActive(-1);
    }, DEBOUNCE_MS);
    pending.current = { timer, request };
  }

  function pick(suggestion: PlaceSuggestion) {
    setValue(suggestion.value);
    onChange?.(suggestion.value, suggestion);
    setSpot(suggestion.position);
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
    <div ref={field}>
      <label htmlFor={id} className={fieldLabelClass}>
        {label}
        {required && <RequiredMark />}
      </label>
      <div className="relative">
        <input
          ref={input}
          id={id}
          name={name}
          required={required}
          maxLength={maxLength}
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          placeholder={placeholder}
          className={suggest ? `${inputClass} pr-10` : inputClass}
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
        {searching && (
          <Loader2
            size={16}
            aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -mt-2 animate-spin text-stone-500 motion-reduce:animate-none"
          />
        )}
        {open && (
          <div className="pointer-events-none absolute inset-x-0 top-full z-10 pt-1">
            <div
              ref={list}
              // Keeps focus in the box, so a press here doesn't close the list first.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              className="pointer-events-auto overflow-hidden rounded-xl border border-stone-200 bg-card shadow-lg"
            >
              <ul id={listId} role="listbox" aria-label="Suggested places" className="py-1">
                {suggestions.map((suggestion, index) => (
                  <li
                    key={`${suggestion.title}\n${suggestion.detail}`}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onClick={() => pick(suggestion)}
                    className={`cursor-pointer px-3 py-1.5 hover:bg-stone-200 ${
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
              <p className="border-t border-stone-200 px-3 py-1.5 text-[11px] text-stone-500">
                Powered by <CreditLink href="https://www.geoapify.com/">Geoapify</CreditLink>
                {" · © "}
                <CreditLink href="https://www.openstreetmap.org/copyright">OpenStreetMap</CreditLink>
              </p>
            </div>
            <div ref={spacer} />
          </div>
        )}
      </div>
      {spot && <input type="hidden" name={spotName(name)} value={JSON.stringify(spot)} />}
      <span role="status" className="sr-only">
        {searching
          ? "Searching…"
          : open &&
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
  query: { kind: PlaceKind; text: string; destination: string | null },
  signal: AbortSignal,
): Promise<PlaceSuggestion[]> {
  try {
    const response = await fetch("/api/places", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(query),
      signal,
    });
    if (!response.ok) return [];
    const body: { suggestions: PlaceSuggestion[] } = await response.json();
    return body.suggestions;
  } catch {
    return [];
  }
}
