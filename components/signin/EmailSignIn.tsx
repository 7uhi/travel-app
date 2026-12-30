"use client";

import { useState, useTransition } from "react";

import { forgetSignInCode, requestSignInCode, submitSignInCode } from "@/actions/sign-in";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui/form";

/**
 * Sign-in by email in two steps: the address, then the code sent to it.
 * `pendingEmail` reopens the second step when the page reloads, as phones
 * often do after a visit to the mail app.
 */
export function EmailSignIn({
  pendingEmail,
  returnTo,
}: {
  pendingEmail: string | null;
  returnTo: string;
}) {
  const [sentTo, setSentTo] = useState(pendingEmail);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function send(email: string, again: boolean) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await requestSignInCode(email);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setSentTo(result.data.email);
      if (again) setNotice("New code sent. Older ones no longer work.");
    });
  }

  if (!sentTo) {
    return (
      <form
        className="space-y-3 text-left"
        onSubmit={(event) => {
          event.preventDefault();
          send(String(new FormData(event.currentTarget).get("email") ?? ""), false);
        }}
      >
        <Field label="Email">
          <input
            type="email"
            name="email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="you@example.com"
            className={inputClass}
          />
        </Field>
        <FormError message={error} />
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-full border border-stone-300 px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-stone-400 disabled:opacity-60"
        >
          {pending ? "Sending…" : "Email me a code"}
        </button>
      </form>
    );
  }

  return (
    <form
      className="space-y-3 text-left"
      onSubmit={(event) => {
        event.preventDefault();
        const code = String(new FormData(event.currentTarget).get("code") ?? "");
        setError(null);
        setNotice(null);
        startTransition(async () => {
          const result = await submitSignInCode(code, returnTo);
          if (!result.success) setError(result.error);
        });
      }}
    >
      <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">
        We sent a code to <strong className="text-ink">{sentTo}</strong>. If you don&apos;t see
        it, check your spam folder.
      </p>
      <Field label="6-digit code">
        <input
          name="code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\s*(\d\s*){6}"
          title="The 6 digits from the email"
          maxLength={12}
          className={`${inputClass} font-mono tracking-[0.3em]`}
        />
      </Field>
      <FormError message={error} />
      <p role="status" className={notice ? "text-sm text-brand-dark" : "sr-only"}>
        {notice}
      </p>
      <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full py-2.5`}>
        {pending ? "One moment…" : "Sign in"}
      </button>
      <div className="flex flex-wrap justify-center gap-x-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => send(sentTo, true)}
          className={secondaryButtonClass}
        >
          Send a new code
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setSentTo(null);
            setError(null);
            setNotice(null);
            startTransition(forgetSignInCode);
          }}
          className={secondaryButtonClass}
        >
          Use another email
        </button>
      </div>
    </form>
  );
}
