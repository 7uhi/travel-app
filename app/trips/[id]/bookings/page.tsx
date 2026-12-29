import { notFound } from "next/navigation";

import { getBookings } from "@/actions/bookings";
import { getTripHeader } from "@/actions/trip";
import { auth } from "@/auth";
import { LoadError } from "@/components/LoadError";
import { TripHeader } from "@/components/TripHeader";
import { AddBookingButton } from "@/components/bookings/AddBookingButton";
import { BookingCard } from "@/components/bookings/BookingCard";

export const metadata = { title: "Bookings" };

export default async function TripBookingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tripRes, bookingsRes] = await Promise.all([getTripHeader(id), getBookings(id)]);

  if (!tripRes.success) {
    if (tripRes.error === "Trip not found.") notFound();
    return <LoadError message={tripRes.error} />;
  }
  if (!bookingsRes.success) return <LoadError message={bookingsRes.error} />;

  const trip = tripRes.data;
  const bookings = bookingsRes.data;
  const session = await auth();
  const canEdit = trip.role === "OWNER" || trip.role === "EDITOR";

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <TripHeader trip={trip} activeTab="bookings" />

      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl">Bookings</h2>
          <AddBookingButton tripId={trip.id} destination={trip.destination} canEdit={canEdit} />
        </div>

        {bookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-sm text-stone-500">
            {canEdit
              ? "No bookings yet. Add flights, stays, and confirmation numbers so they're easy to find."
              : "No bookings yet. You can add your own, and only you will see them."}
          </div>
        ) : (
          <ul className="space-y-3">
            {bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                destination={trip.destination}
                currentUserId={session?.user?.id ?? null}
                canEdit={canEdit}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
