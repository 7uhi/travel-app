"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";

import { createPoll } from "@/actions/polls";
import { DeadlineField } from "@/components/polls/DeadlineField";
import { Dialog } from "@/components/ui/Dialog";
import {
  Field,
  fieldLabelClass,
  FormError,
  inputClass,
  primaryButtonClass,
  RequiredMark,
  secondaryButtonClass,
} from "@/components/ui/form";
import {
  endOfLocalDay,
  MAX_OPTION_LENGTH,
  MAX_POLL_OPTIONS,
  MAX_QUESTION_LENGTH,
  MIN_POLL_OPTIONS,
} from "@/lib/polls";

/** Opens the new-poll dialog. Rendered for OWNER/EDITOR only. */
export function NewPollButton({ tripId }: { tripId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-full bg-pine px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-pine-dark"
      >
        <Plus size={16} />
        New poll
      </button>
      {open && <NewPollDialog tripId={tripId} onClose={() => setOpen(false)} />}
    </>
  );
}

function NewPollDialog({ tripId, onClose }: { tripId: string; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function close() {
    if (!pending) onClose();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const closesOn = String(new FormData(event.currentTarget).get("closesOn") ?? "");
    startTransition(async () => {
      const result = await createPoll(tripId, {
        question,
        options,
        multiple,
        closesAt: endOfLocalDay(closesOn),
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open onClose={close} title="New poll">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Question" required>
          <input
            required
            maxLength={MAX_QUESTION_LENGTH}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Where should we stay?"
            className={inputClass}
            data-autofocus
          />
        </Field>

        <fieldset className="min-w-0">
          <legend className={fieldLabelClass}>
            Options
            <RequiredMark />
          </legend>
          <div className="space-y-2">
            {options.map((option, index) => (
              <div key={index} className="flex items-center gap-1">
                <input
                  required={index < MIN_POLL_OPTIONS}
                  maxLength={MAX_OPTION_LENGTH}
                  value={option}
                  onChange={(event) =>
                    setOptions(options.map((o, i) => (i === index ? event.target.value : o)))
                  }
                  aria-label={`Option ${index + 1}`}
                  placeholder={["Beach house", "Hotel in town"][index] ?? "Another option"}
                  className={inputClass}
                />
                {options.length > MIN_POLL_OPTIONS && (
                  <button
                    type="button"
                    onClick={() => setOptions(options.filter((_, i) => i !== index))}
                    aria-label={`Remove option ${index + 1}`}
                    className="shrink-0 rounded-full p-2 text-stone-500 transition-colors hover:bg-stone-100 hover:text-ink"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {options.length < MAX_POLL_OPTIONS && (
            <button
              type="button"
              onClick={() => setOptions([...options, ""])}
              className="mt-2 flex items-center gap-1.5 rounded-full py-1.5 text-sm font-medium text-pine transition-colors hover:text-pine-dark"
            >
              <Plus size={15} />
              Add option
            </button>
          )}
        </fieldset>

        <DeadlineField />

        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={multiple}
            onChange={(event) => setMultiple(event.target.checked)}
            className="size-4 accent-pine"
          />
          Let people pick more than one
        </label>

        <FormError message={error} />

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={close} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={pending} className={primaryButtonClass}>
            {pending ? "Starting…" : "Start poll"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
