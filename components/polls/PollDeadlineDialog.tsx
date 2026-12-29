"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { setPollDeadline } from "@/actions/polls";
import { DeadlineField } from "@/components/polls/DeadlineField";
import { Dialog } from "@/components/ui/Dialog";
import { FormError, primaryButtonClass, secondaryButtonClass } from "@/components/ui/form";
import { endOfLocalDay } from "@/lib/polls";
import type { TripPoll } from "@/types";

/** Gives a poll a new deadline, which also reopens a closed one. */
export function PollDeadlineDialog({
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

  function submit(formData: FormData) {
    startTransition(async () => {
      const result = await setPollDeadline(
        poll.id,
        endOfLocalDay(String(formData.get("closesOn") ?? "")),
      );
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open onClose={close} title={poll.open ? "Change deadline" : "Reopen poll"} size="sm">
      <form action={submit} className="space-y-4">
        <DeadlineField />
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
