import Link from "next/link";
import { redirect } from "next/navigation";

import { auth, signIn } from "@/auth";
import { signInReturnPath } from "@/lib/navigation";

export const metadata = { title: "Sign in" };

/**
 * Where Auth.js sends anyone who needs to sign in (auth.config.ts), and where
 * it returns them with `?error=` when Google sign-in fails. For most people
 * this is their first look at Roam, straight from a friend's invite link.
 */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const [session, { callbackUrl, error }] = await Promise.all([
    auth(),
    searchParams,
  ]);
  const returnTo = signInReturnPath(callbackUrl);
  if (session?.user) redirect(returnTo);

  const invited = returnTo.startsWith("/invite/");

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <div className="rounded-3xl border border-stone-200/80 bg-white p-8 text-center shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <span
          aria-hidden
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pine font-display text-2xl text-white"
        >
          R
        </span>
        <h1 className="mt-6 font-display text-3xl tracking-tight">
          {invited ? "You're invited to a trip" : "Sign in to Roam"}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-stone-600">
          {invited
            ? "Sign in to see the trip and who invited you. You can look it over before you join."
            : "Your trips, dates, ideas, and expenses are waiting."}
        </p>

        {error && (
          <p
            role="alert"
            className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error === "AccessDenied"
              ? "Google didn't let that account in. Try a different one."
              : "Sign-in didn't go through. Please try again."}
          </p>
        )}

        <form
          className="mt-8"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: returnTo });
          }}
        >
          <button
            type="submit"
            className="rounded-full bg-pine px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-pine-dark"
          >
            Sign in with Google
          </button>
        </form>
        <p className="mt-3 text-xs text-stone-500">
          By signing in, you agree to the{" "}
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
      <Link
        href="/"
        className="mt-6 text-center text-sm font-medium text-pine transition-colors hover:text-pine-dark"
      >
        What is Roam?
      </Link>
    </main>
  );
}
