"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { setPollClosing } from "@/actions/polls";
import { PollClosingField, readClosing } from "@/components/polls/PollClosingField";
import { Dialog } from "@/components/ui/Dialog";
import { FormError, primaryButtonClass, secondaryButtonClass } from "@/components/ui/form";
import type { TripPoll } from "@/types";

/** Changes how a poll closes, which also reopens a closed one. */
export function PollClosingDialog({
  poll,
  onClose,
}: {
  poll: TripPoll;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function close() {
    if (!pending) onClose();
  }

  // Not a form action: React would reset the date after an error.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await setPollClosing(poll.id, readClosing(formData));
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open onClose={close} title={poll.open ? "Change how voting closes" : "Reopen poll"} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <PollClosingField
          initial={poll.open && !poll.closesAt ? (poll.closesWhenAllVoted ? "allVoted" : "manual") : "deadline"}
        />
        <FormError message={error} />
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={close} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={pending} className={primaryButtonClass}>
            {pending ? "Saving…" : poll.open ? "Save" : "Reopen"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
