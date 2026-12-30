import { redirect } from "next/navigation";

import { getMyProfile } from "@/actions/preferences";
import { auth } from "@/auth";
import { LoadError } from "@/components/LoadError";
import { PreferenceForm } from "@/components/preferences/PreferenceForm";
import { safeLocalPath } from "@/lib/navigation";

export const metadata = { title: "Your travel profile" };

/**
 * The account-level travel profile, shown just after a member first signs
 * in and reachable later to edit. Deliberately skippable: most people arrive
 * from an invite link wanting to see a trip, and a wall of questions between
 * them and it is how onboarding funnels die. Anyone who skips is nudged again
 * by the banner on the trip page.
 */
export default async function ProfileOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; q?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/signin?callbackUrl=/onboarding");

  const profileRes = await getMyProfile();
  if (!profileRes.success) return <LoadError message={profileRes.error} />;

  // Only ever bounce back into the app, never to an attacker-supplied origin.
  const { next, q } = await searchParams;
  const returnTo = safeLocalPath(next, "/trips");
  // `q` opens one question, from a row on the profile summary. An id the page
  // doesn't know is ignored, so a stale link just opens the page.

  return (
    <main className="mx-auto max-w-5xl px-4 pt-3 pb-12 sm:px-6">
      <PreferenceForm
        mode="profile"
        title="Travel profile"
        description="Every trip starts from these. Skip anything you like."
        startAt={typeof q === "string" ? q : undefined}
        userId={session.user.id}
        profile={profileRes.data}
        returnTo={returnTo}
      />
    </main>
  );
}
