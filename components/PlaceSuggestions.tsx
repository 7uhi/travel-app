"use client";

import { createContext, useContext } from "react";

const PlaceSuggestionsContext = createContext(false);

/** Tells every PlaceField below it whether the server can suggest places. */
export function PlaceSuggestionsProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <PlaceSuggestionsContext value={enabled}>{children}</PlaceSuggestionsContext>
  );
}

/** False outside the provider, such as in the static /preview demo. */
export function usePlaceSuggestions(): boolean {
  return useContext(PlaceSuggestionsContext);
}
