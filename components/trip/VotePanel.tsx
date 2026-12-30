import Link from "next/link";

import { LocalTime } from "@/components/polls/LocalTime";
import type { TripSections } from "@/types";

/** The next poll this person hasn't voted on, if there is one. */
export function VotePanel({
  tripId,
  sections,
  className = "",
}: {
  tripId: string;
  sections: TripSections | null;
  className?: string;
}) {
  const poll = sections?.pollsToVote[0];
  if (!poll) return null;
  return (
    <section
      aria-label="Waiting for your vote"
      className={`flex-wrap items-center gap-3 rounded-2xl bg-stone-100 p-4 ${className}`}
    >
      <div className="min-w-0 flex-[1_1_9rem]">
        <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{poll.question}</p>
        <p className="mt-0.5 text-sm text-stone-600">
          {poll.closesAt ? (
            <>
              Closes <LocalTime iso={poll.closesAt} />
            </>
          ) : (
            "Waiting for your vote"
          )}
        </p>
      </div>
      <Link
        href={`/trips/${tripId}/ideas`}
        className="flex min-h-11 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-white transition-colors hover:bg-ink-soft md:flex-1"
      >
        Vote
      </Link>
    </section>
  );
}
