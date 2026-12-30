import Link from "next/link";

export default function TripNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="font-display font-bold text-3xl">Trip not found</h1>
      <p className="mt-3 text-sm text-stone-600">
        This trip may have been deleted, or the link is wrong.
      </p>
      <Link
        href="/trips"
        className="mt-6 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ink-soft"
      >
        Back to trips
      </Link>
    </main>
  );
}
