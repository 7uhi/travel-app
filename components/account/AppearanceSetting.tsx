"use client";

import { useSyncExternalStore } from "react";

import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { chooseTheme, onThemeChoice, themeChoice, type ThemeChoice } from "@/lib/theme";

const OPTIONS = [
  ["auto", "Automatic"],
  ["light", "Light"],
  ["dark", "Dark"],
] as const;

/** The account page's light or dark choice; it applies as soon as it's changed. */
export function AppearanceSetting() {
  const choice = useSyncExternalStore<ThemeChoice>(onThemeChoice, themeChoice, () => "auto");
  return (
    <section className="mt-8 rounded-2xl bg-stone-100 p-6">
      <h2 className="text-lg font-semibold">Appearance</h2>
      <p className="mt-2 text-sm text-stone-600">
        Automatic follows this device&apos;s light or dark setting. Your choice
        applies to this device only.
      </p>
      <SegmentedControl
        legend="Appearance"
        options={OPTIONS}
        value={choice}
        onChange={chooseTheme}
        className="mt-4 max-w-sm"
      />
    </section>
  );
}
