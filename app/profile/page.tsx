import Link from "next/link";
import { redirect } from "next/navigation";

import { getMyProfile } from "@/actions/preferences";
import { auth } from "@/auth";
import { HomeShell } from "@/components/HomeShell";
import { LoadError } from "@/components/LoadError";
import { EDIT_PROFILE_PATH, TravelProfileCard } from "@/components/preferences/TravelProfileCard";
import { primaryButtonClass } from "@/components/ui/form";
import { nameStepPath } from "@/lib/navigation";
import { isBlankProfile } from "@/lib/preference-summary";

export const metadata = { title: "Travel profile" };

/** The travel profile read back; /onboarding is where it's edited. */
export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/signin?callbackUrl=/profile");
  if (!session.user.name) redirect(nameStepPath("/profile"));

  const result = await getMyProfile();
  if (!result.success) return <LoadError message={result.error} />;
  // A saved profile with nothing in it has nothing to read back; it gets the
  // same invitation as no profile at all.
  const profile = result.data && !isBlankProfile(result.data) ? result.data : null;

  return (
    <HomeShell
      activeTab="profile"
      title="Travel profile"
      narrow
      action={
        profile && (
          <Link href={EDIT_PROFILE_PATH} className={primaryButtonClass}>
            Edit
          </Link>
        )
      }
    >
      <TravelProfileCard profile={profile} />
    </HomeShell>
  );
}
