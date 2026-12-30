import Link from "next/link";

import { AI_EARLIEST_START, POLICY_NOTICE_UNTIL } from "@/lib/legal";

/** Tells signed-in people about the latest significant policy change, for a while. */
export function PolicyNotice() {
  if (new Date() >= POLICY_NOTICE_UNTIL) return null;
  return (
    <aside
      aria-label="Privacy policy update"
      className="mt-6 rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-600"
    >
      We&apos;ve updated our privacy policy to cover emails about your trips,
      which you can turn off, and optional AI suggestions. Suggestions won&apos;t
      start before {AI_EARLIEST_START}, and your answers are used only if you
      agree.{" "}
      <Link
        href="/privacy"
        className="font-medium text-brand underline-offset-2 hover:underline"
      >
        See what changed
      </Link>
    </aside>
  );
}
