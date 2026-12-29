import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { NameForm } from "@/components/account/NameForm";
import { safeLocalPath } from "@/lib/navigation";

export const metadata = { title: "Your name" };

/** Asked right after a first sign-in by email, which brings no name; also edits it later. */
export default async function NamePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/signin?callbackUrl=/account/name");
  const next = safeLocalPath((await searchParams).next, "/trips");

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <div className="rounded-3xl border border-stone-200/80 bg-white p-8 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <h1 className="font-display text-3xl tracking-tight">What&apos;s your name?</h1>
        <p className="mt-3 text-sm leading-relaxed text-stone-600">
          People on your trips will see it.
        </p>
        <NameForm name={session.user.name ?? ""} next={next} />
      </div>
    </main>
  );
}
