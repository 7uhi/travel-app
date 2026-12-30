import Link from "next/link";
import { redirect } from "next/navigation";

import { primaryButtonClass } from "@/components/ui/form";
import { turnTripEmailsOff, verifyUnsubscribe } from "@/lib/reminders/unsubscribe";

export const metadata = { title: "Trip emails", robots: { index: false } };

/** Where an email's "Stop these emails" link leads. Works without signing in. */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, token, done } = await searchParams;
  const valid = verifyUnsubscribe(user, token) !== null;

  async function unsubscribe() {
    "use server";
    const userId = verifyUnsubscribe(user, token);
    if (userId) await turnTripEmailsOff(userId);
    redirect(userId ? "/unsubscribe?done=1" : "/unsubscribe");
  }

  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center sm:px-6">
      <h1 className="font-display font-bold text-4xl tracking-tight">
        {done ? "You're unsubscribed" : "Stop trip emails?"}
      </h1>
      {done ? (
        <p className="mt-4 text-stone-600">
          You won&apos;t get trip emails anymore. You can turn them back on from
          your <AccountLink />.
        </p>
      ) : valid ? (
        <>
          <p className="mt-4 text-stone-600">
            You won&apos;t get reminders or news about your trips by email. Your
            trips stay as they are.
          </p>
          <form action={unsubscribe} className="mt-6">
            <button type="submit" className={primaryButtonClass}>
              Stop emails
            </button>
          </form>
        </>
      ) : (
        <p className="mt-4 text-stone-600">
          This link no longer works. You can turn trip emails off from your{" "}
          <AccountLink />.
        </p>
      )}
    </main>
  );
}

function AccountLink() {
  return (
    <Link
      href="/account"
      className="font-medium text-brand underline-offset-2 hover:underline"
    >
      account page
    </Link>
  );
}
