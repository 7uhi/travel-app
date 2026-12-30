"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trophy } from "lucide-react";

import { setGuestVotes } from "@/actions/poll-guest";
import { LocalTime } from "@/components/polls/LocalTime";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui/form";
import { MAX_GUEST_NAME_LENGTH, pollResult, topBy } from "@/lib/polls";
import type { SharedPoll } from "@/types";

/** One poll for someone without an account: pick, type a name, vote. */
export function GuestBallot({ token, poll }: { token: string; poll: SharedPoll }) {
  const [chosen, setChosen] = useState(poll.mine?.optionIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function save(name: string, optionIds: string[]) {
    setError(null);
    setStatus("");
    startTransition(async () => {
      const result = await setGuestVotes(token, name, optionIds);
      if (result.success) {
        setChosen(optionIds);
        setStatus(optionIds.length > 0 ? "Your vote is in." : "Your vote was removed.");
      } else {
        setError(result.error);
      }
      // Also after a failure: the poll may have closed meanwhile.
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen.length === 0) {
          setError("Pick an option first.");
          return;
        }
        save(String(new FormData(event.currentTarget).get("name") ?? ""), chosen);
      }}
    >
      <p className="text-sm text-stone-600">
        {poll.askedBy ? `${poll.askedBy} is asking` : "Your group is asking"}
      </p>
      <h1 className="mt-1 font-display text-3xl tracking-tight [overflow-wrap:anywhere]">
        {poll.question}
      </h1>
      <p className="mt-2 text-xs text-stone-600">
        {poll.open ? (
          <>
            {poll.multiple ? "Pick as many as you like" : "Pick one"}
            {poll.closesAt && (
              <>
                {" · Voting closes "}
                <LocalTime iso={poll.closesAt} />
              </>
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
        <p className="mt-4 flex items-start gap-2 text-sm font-medium text-pine [overflow-wrap:anywhere]">
          <Trophy size={16} aria-hidden className="mt-0.5 shrink-0" />
          {pollResult(topBy(poll.options, (option) => option.count))}
        </p>
      )}

      <fieldset disabled={!poll.open || pending} className="mt-5 min-w-0 space-y-2">
        <legend className="sr-only">Options</legend>
        {poll.options.map((option) => {
          const picked = chosen.includes(option.id);
          return (
            <label
              key={option.id}
              className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-pine/30 ${
                picked ? "border-pine bg-pine-soft/60" : "border-stone-200"
              } ${poll.open ? "cursor-pointer hover:border-pine" : ""}`}
            >
              <input
                type={poll.multiple ? "checkbox" : "radio"}
                name="option"
                checked={picked}
                onChange={() =>
                  setChosen(
                    !poll.multiple
                      ? [option.id]
                      : picked
                        ? chosen.filter((id) => id !== option.id)
                        : [...chosen, option.id],
                  )
                }
                className="shrink-0 accent-pine"
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option.label}</span>
              <span className="shrink-0 text-xs tabular-nums text-stone-600">
                {option.count} {option.count === 1 ? "vote" : "votes"}
              </span>
            </label>
          );
        })}
      </fieldset>

      {poll.open && (
        <div className="mt-5 space-y-4">
          <Field label="Your name" hint="The group sees your name next to your vote.">
            <input
              name="name"
              required
              maxLength={MAX_GUEST_NAME_LENGTH}
              defaultValue={poll.mine?.name ?? ""}
              autoComplete="name"
              className={inputClass}
            />
          </Field>
          <FormError message={error} />
          <p role="status" className={status ? "text-sm font-medium text-pine-dark" : "sr-only"}>
            {status}
          </p>
          <button
            type="submit"
            disabled={pending}
            className={`${primaryButtonClass} w-full py-2.5`}
          >
            {pending ? "Saving…" : poll.mine ? "Change my vote" : "Vote"}
          </button>
          {poll.mine && (
            <button
              type="button"
              disabled={pending}
              onClick={() => save("", [])}
              className={`${secondaryButtonClass} w-full`}
            >
              Remove my vote
            </button>
          )}
          <p className="text-center text-xs text-stone-500">
            By voting, you agree to the{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-ink">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      )}
      {!poll.open && <FormError message={error} className="mt-4" />}
    </form>
  );
}
