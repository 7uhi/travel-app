import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { auth, signIn } from "@/auth";
import { ForgetTrips } from "@/components/offline/SavedTrips";
import { EmailSignIn } from "@/components/signin/EmailSignIn";
import { signInReturnPath } from "@/lib/navigation";
import { isEmailSignInEnabled, pendingSignInEmail } from "@/lib/sign-in-code";
import { SIGN_IN_COOKIE } from "@/lib/sign-in-cookie";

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

  const byEmail = isEmailSignInEnabled();
  const pendingEmail = byEmail
    ? await pendingSignInEmail((await cookies()).get(SIGN_IN_COOKIE)?.value)
    : null;
  const invited = returnTo.startsWith("/invite/");

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <ForgetTrips />
      <div className="rounded-3xl bg-stone-100 p-8 text-center">
        <span
          aria-hidden
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand font-display font-bold text-2xl text-page"
        >
          R
        </span>
        <h1 className="mt-6 font-display font-bold text-3xl tracking-tight">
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
            className="w-full rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-page transition-colors hover:bg-ink-soft"
          >
            Sign in with Google
          </button>
        </form>
        {byEmail && (
          <>
            <p className="my-5 flex items-center gap-3 text-xs text-stone-500 before:h-px before:flex-1 before:bg-stone-200 after:h-px after:flex-1 after:bg-stone-200">
              or
            </p>
            <EmailSignIn pendingEmail={pendingEmail} returnTo={returnTo} />
          </>
        )}
        <p className="mt-5 text-xs text-stone-500">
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
        className="mt-6 text-center text-sm font-medium text-brand transition-colors hover:text-brand-dark"
      >
        What is Roam?
      </Link>
    </main>
  );
}
