import Link from "next/link";
import { redirect } from "next/navigation";

import { getSharedPoll } from "@/actions/poll-guest";
import { GuestBallot } from "@/components/polls/GuestBallot";

// The link is meant for the people it was sent to, not for search engines.
export const metadata = { title: "Vote", robots: { index: false } };

/** A poll's link: anyone who has it votes here without an account. */
export default async function VotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getSharedPoll(token);
  if (result.success && "tripId" in result.data) {
    redirect(`/trips/${result.data.tripId}/ideas`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <div className="rounded-3xl border border-stone-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] sm:p-8">
        {result.success && "poll" in result.data ? (
          <GuestBallot token={token} poll={result.data.poll} />
        ) : (
          <>
            <h1 className="font-display text-3xl tracking-tight">This poll won&apos;t open</h1>
            <p className="mt-3 text-sm text-stone-600">{!result.success && result.error}</p>
          </>
        )}
      </div>
      <Link
        href="/"
        className="mt-6 text-center text-sm font-medium text-pine transition-colors hover:text-pine-dark"
      >
        What is Roam?
      </Link>
    </main>
  );
}
