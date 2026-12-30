import { useSyncExternalStore } from "react";

/**
 * The days of the plan that someone closed, remembered in their browser by the
 * days' ids. Kept outside the list so that a button elsewhere can close them all.
 */

const keyOf = (dayId: string) => `day-closed:${dayId}`;
const listeners = new Set<() => void>();

function isClosed(dayId: string): boolean {
  try {
    return localStorage.getItem(keyOf(dayId)) === "1";
  } catch {
    // Storage is blocked, so days stay open.
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Closed in another tab.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function closeDays(dayIds: string[], closed: boolean): void {
  try {
    for (const id of dayIds) {
      if (closed) localStorage.setItem(keyOf(id), "1");
      else localStorage.removeItem(keyOf(id));
    }
  } catch {
    // As above.
  }
  for (const listener of listeners) listener();
}

/** Whether all of these days are closed. The server can't know, so they start open. */
export function useDaysClosed(dayIds: string[]): boolean {
  return useSyncExternalStore(
    subscribe,
    () => dayIds.length > 0 && dayIds.every(isClosed),
    () => false,
  );
}
