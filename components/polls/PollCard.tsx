"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Trophy } from "lucide-react";

import { closePoll, deletePoll, setPollVotes } from "@/actions/polls";
import { Avatar } from "@/components/Avatar";
import { LocalTime } from "@/components/polls/LocalTime";
import { PollClosingDialog } from "@/components/polls/PollClosingDialog";
import { SharePollDialog } from "@/components/polls/SharePollDialog";
import { FormError, primaryButtonClass } from "@/components/ui/form";
import type { ActionResult } from "@/lib/action-result";
import { leadingOptions, pollResult, voteCount, voterCount } from "@/lib/polls";
import type { TripPoll } from "@/types";

const MAX_VISIBLE_VOTERS = 5;

const manageClass =
  "rounded-full px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-ink disabled:opacity-60";

/** One poll: every member votes by tapping options; owners and editors manage it. */
export function PollCard({
  poll,
  currentUserId,
  memberCount,
  canEdit,
}: {
  poll: TripPoll;
  currentUserId: string | null;
  memberCount: number;
  canEdit: boolean;
}) {
  const [closingOpen, setClosingOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  /** Options tapped but not saved, on polls where a vote needs confirming. */
  const [draft, setDraft] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const mine = poll.options
    .filter((option) => option.votes.some((vote) => vote.userId === currentUserId))
    .map((option) => option.id);
  const voters = voterCount(poll.options);
  const guests = poll.guests.length;
  const everyone = voters + guests;
  const guestNames = new Map(poll.guests.map((guest) => [guest.id, guest.name]));

  // The last vote ends such a poll, so a stray tap mustn't cast it, and
  // someone picking several options has to be able to finish.
  const confirms = poll.open && poll.closesWhenAllVoted;
  const chosen = confirms && draft ? draft : mine;
  const unsaved =
    chosen.length !== mine.length || chosen.some((id) => !mine.includes(id));

  function run(action: () => Promise<ActionResult<unknown>>) {
    startTransition(async () => {
      const result = await action();
      setError(result.success ? null : result.error);
      setDraft(null);
      // Also after a failure: the poll may have closed or changed meanwhile.
      router.refresh();
    });
  }

  function pick(optionId: string) {
    const next = chosen.includes(optionId)
      ? chosen.filter((id) => id !== optionId)
      : poll.multiple
        ? [...chosen, optionId]
        : [optionId];
    if (confirms) setDraft(next);
    else run(() => setPollVotes(poll.id, next));
  }

  return (
    <li className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <h3 className="font-medium [overflow-wrap:anywhere]">{poll.question}</h3>
      <p className="mt-1 text-xs text-stone-600">
        {poll.open ? (
          <>
            {poll.multiple ? "Pick as many as you like" : "Pick one"}
            {poll.closesAt ? (
              <>
                {" · Voting closes "}
                <LocalTime iso={poll.closesAt} />
              </>
            ) : (
              poll.closesWhenAllVoted && " · Voting closes once everyone has voted"
            )}
          </>
        ) : (
          <>
            {"Voting closed "}
            <LocalTime iso={poll.closesAt!} />
          </>
        )}
      </p>

      {!poll.open && (
        <p className="mt-3 flex items-start gap-2 text-sm font-medium text-pine [overflow-wrap:anywhere]">
          <Trophy size={16} aria-hidden className="mt-0.5 shrink-0" />
          {pollResult(leadingOptions(poll.options))}
        </p>
      )}

      <ul className="mt-3 space-y-2">
        {poll.options.map((option) => {
          const picked = chosen.includes(option.id);
          const total = voteCount(option);
          const share = everyone === 0 ? 0 : (total / everyone) * 100;
          const people = [
            ...option.votes.map(({ userId, user }) => ({
              id: userId,
              name: user.name,
              image: user.image,
              label: user.name ?? "a member",
            })),
            ...option.guestVotes.map(({ guestId }) => {
              const name = guestNames.get(guestId) ?? null;
              return { id: guestId, name, image: null, label: `${name ?? "someone"} (guest)` };
            }),
          ];
          const row = (
            <>
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 bg-pine-soft transition-[width]"
                style={{ width: `${share}%` }}
              />
              <span className="relative flex min-w-0 flex-1 items-center gap-2 text-left">
                {picked && <Check size={15} aria-hidden className="shrink-0 text-pine" />}
                <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
                {picked && !poll.open && <span className="sr-only">(your vote)</span>}
              </span>
              <span className="relative flex shrink-0 items-center gap-2">
                <span aria-hidden className="flex -space-x-2">
                  {people.slice(0, MAX_VISIBLE_VOTERS).map((person) => (
                    <span
                      key={person.id}
                      title={person.label}
                      className="rounded-full ring-2 ring-white"
                    >
                      <Avatar name={person.name} image={person.image} size={22} />
                    </span>
                  ))}
                </span>
                <span className="min-w-4 text-right tabular-nums text-stone-600">
                  <span aria-hidden>{total}</span>
                  <span className="sr-only">
                    {`${total} ${total === 1 ? "vote" : "votes"}`}
                    {total > 0 && `: ${people.map((person) => person.label).join(", ")}`}
                  </span>
                </span>
              </span>
            </>
          );
          const rowClass = `relative flex min-h-11 w-full items-center gap-3 overflow-hidden rounded-xl border px-3 py-2 text-sm ${
            picked ? "border-pine" : "border-stone-200"
          }`;
          return (
            <li key={option.id}>
              {poll.open ? (
                <button
                  type="button"
                  onClick={() => pick(option.id)}
                  disabled={pending}
                  aria-pressed={picked}
                  className={`${rowClass} transition-colors hover:border-pine disabled:opacity-70`}
                >
                  {row}
                </button>
              ) : (
                <div className={rowClass}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>

      {confirms && unsaved && (
        <button
          type="button"
          onClick={() => run(() => setPollVotes(poll.id, chosen))}
          disabled={pending}
          className={`mt-3 ${primaryButtonClass}`}
        >
          {pending
            ? "Saving…"
            : mine.length === 0
              ? "Vote"
              : chosen.length === 0
                ? "Remove my vote"
                : "Change my vote"}
        </button>
      )}
      {poll.open && mine.length > 0 && !unsaved && (
        <p className="mt-3 text-xs text-stone-600">
          You voted. You can change your vote until voting closes.
        </p>
      )}

      <FormError message={error} className="mt-3" />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-xs text-stone-600">
          {everyone === 0
            ? "No votes yet"
            : poll.open
              ? `${voters} of ${memberCount} voted`
              : `${everyone} ${everyone === 1 ? "person" : "people"} voted`}
          {poll.open && guests > 0 && ` + ${guests} ${guests === 1 ? "guest" : "guests"}`}
          {poll.createdBy && ` · Asked by ${poll.createdBy.name ?? "a member"}`}
        </p>
        {canEdit && (
          <div className="-mx-2.5 flex flex-wrap items-center">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              disabled={pending}
              className={manageClass}
            >
              Share
            </button>
            <button
              type="button"
              onClick={() => setClosingOpen(true)}
              disabled={pending}
              className={manageClass}
            >
              {poll.open ? "Change closing" : "Reopen"}
            </button>
            {poll.open && (
              <button
                type="button"
                onClick={() => run(() => closePoll(poll.id))}
                disabled={pending}
                className={manageClass}
              >
                Close voting
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Delete this poll and its votes?")) {
                  run(() => deletePoll(poll.id));
                }
              }}
              disabled={pending}
              className={manageClass}
            >
              Delete
            </button>
          </div>
        )}
      </div>

      {shareOpen && <SharePollDialog poll={poll} onClose={() => setShareOpen(false)} />}
      {closingOpen && (
        <PollClosingDialog poll={poll} onClose={() => setClosingOpen(false)} />
      )}
    </li>
  );
}
