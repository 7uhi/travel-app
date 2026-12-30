import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { OfflineSupport } from "@/components/offline/SavedTrips";
import { PlaceSuggestionsProvider } from "@/components/PlaceSuggestions";
import { nameStepPath } from "@/lib/navigation";
import { arePlaceSuggestionsEnabled } from "@/lib/places";

/**
 * proxy.ts only verifies the session cookie, so a cookie from a since-deleted
 * account (another device) gets through it; auth() refuses it (auth.ts), and
 * this sends that visitor to sign in instead of an error screen.
 */
export default async function TripsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/signin?callbackUrl=/trips");
  if (!session.user.name) redirect(nameStepPath("/trips"));
  return (
    <PlaceSuggestionsProvider enabled={arePlaceSuggestionsEnabled()}>
      <OfflineSupport />
      {children}
    </PlaceSuggestionsProvider>
  );
}
