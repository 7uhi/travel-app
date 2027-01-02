import Link from "next/link";
import { redirect } from "next/navigation";

import { getAccountDeletionPlan } from "@/actions/account";
import { auth, signOut } from "@/auth";
import { AppearanceSetting } from "@/components/account/AppearanceSetting";
import { DeleteAccountButton } from "@/components/account/DeleteAccountButton";
import { NotificationsSwitch } from "@/components/account/NotificationsSwitch";
import { TripEmailsSwitch } from "@/components/account/TripEmailsSwitch";
import { LegalLinks } from "@/components/legal/LegalPage";
import { Avatar } from "@/components/Avatar";
import { HomeShell } from "@/components/HomeShell";
import { LoadError } from "@/components/LoadError";
import { DELETE_ACCOUNT_PHRASE, DELETED_USER_NAME } from "@/lib/account";
import { prisma } from "@/lib/prisma";
import { pushPublicKey } from "@/lib/push/send";
import { remindersReach } from "@/lib/reminders/config";

export const metadata = { title: "Your account" };

/**
 * Account overview: who you're signed in as, sign out, light or dark,
 * notifications, trip emails, and account deletion.
 */
export default async function AccountPage() {
  const session = await auth();
  if (!session?.user) redirect("/signin?callbackUrl=/account");

  const planRes = await getAccountDeletionPlan();
  if (!planRes.success) return <LoadError message={planRes.error} />;
  const plan = planRes.data;
  const { name, email, image } = session.user;
  // Not offered while trip emails are off, so it can't promise any.
  const emailSetting =
    email && remindersReach(email)
      ? await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { tripEmailsOffAt: true },
        })
      : null;

  const pushKey = pushPublicKey();

  return (
    <HomeShell activeTab="account" title="Your account" narrow>
      <section className="mt-6 rounded-2xl bg-stone-100 p-6">
        <div className="flex items-center gap-4">
          <Avatar name={name ?? null} image={image} size={48} />
          <div className="min-w-0">
            <p className="truncate font-medium">{name ?? email}</p>
            {name && <p className="truncate text-sm text-stone-600">{email}</p>}
          </div>
          <Link
            href="/account/name?next=/account"
            className="ml-auto shrink-0 text-sm font-medium text-brand underline-offset-2 hover:underline"
          >
            Change name
          </Link>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <button
              type="submit"
              className="rounded-full border border-stone-300 px-5 py-2 text-sm font-medium text-stone-700 transition-colors hover:border-stone-400 hover:text-ink"
            >
              Sign out
            </button>
          </form>
        </div>
      </section>

      <AppearanceSetting />

      {pushKey && <NotificationsSwitch publicKey={pushKey} />}

      {emailSetting && (
        <TripEmailsSwitch on={emailSetting.tripEmailsOffAt === null} />
      )}

      <section
        aria-labelledby="delete-account"
        className="mt-8 rounded-2xl border border-red-200 bg-page p-6"
      >
        <h2 id="delete-account" className="text-lg font-semibold">
          Delete account
        </h2>
        <p className="mt-2 text-sm text-stone-600">
          Your name, email, photo, travel profile, and any Google sign-in link
          are erased, and you&apos;re signed out on every device. Expenses and
          repayments you were part of stay on their trips so everyone else&apos;s
          balances still add up — they&apos;ll show you as “{DELETED_USER_NAME}”,
          as will ideas you suggested.
        </p>

        {plan.blockers.length > 0 ? (
          <div className="mt-5">
            <p className="text-sm font-medium">Before you can delete your account:</p>
            <ul className="mt-2 space-y-2">
              {plan.blockers.map((blocker) => (
                <li
                  key={blocker.tripId}
                  className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700"
                >
                  {blocker.message}{" "}
                  <Link
                    href={
                      blocker.reason === "owner"
                        ? `/trips/${blocker.tripId}`
                        : `/trips/${blocker.tripId}/expenses`
                    }
                    className="font-medium text-brand underline-offset-2 hover:underline"
                  >
                    Open trip
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {plan.tripsToDelete.length > 0 && (
              <TripList
                heading="These trips have no one else on them and will be deleted:"
                trips={plan.tripsToDelete}
              />
            )}
            {plan.tripsToLeave.length > 0 && (
              <TripList
                heading="You'll leave these trips; they carry on for everyone else:"
                trips={plan.tripsToLeave}
              />
            )}
            <DeleteAccountButton confirmPhrase={DELETE_ACCOUNT_PHRASE} />
          </div>
        )}
      </section>

      <LegalLinks className="mt-10" />
    </HomeShell>
  );
}

function TripList({
  heading,
  trips,
}: {
  heading: string;
  trips: { id: string; title: string }[];
}) {
  return (
    <div>
      <p className="text-sm font-medium">{heading}</p>
      <ul className="mt-1 list-disc pl-5 text-sm text-stone-700">
        {trips.map((trip) => (
          <li key={trip.id}>{trip.title}</li>
        ))}
      </ul>
    </div>
  );
}
