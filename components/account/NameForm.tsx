"use client";

import { useState, useTransition } from "react";

import { saveMyName } from "@/actions/account";
import { Field, FormError, inputClass, primaryButtonClass } from "@/components/ui/form";

export function NameForm({ name, next }: { name: string; next: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const typed = String(new FormData(event.currentTarget).get("name") ?? "");
        startTransition(async () => {
          const result = await saveMyName(typed, next);
          if (!result.success) setError(result.error);
        });
      }}
    >
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={60}
          defaultValue={name}
          autoComplete="name"
          className={inputClass}
        />
      </Field>
      <FormError message={error} />
      <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full py-2.5`}>
        {pending ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
