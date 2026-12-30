import { notFound } from "next/navigation";

import { getBookings } from "@/actions/bookings";
import { getTripMembers } from "@/actions/members";
import { getTripHeader } from "@/actions/trip";
import { auth } from "@/auth";
import { LoadError } from "@/components/LoadError";
import { TripShell } from "@/components/TripShell";
import { AddBookingButton } from "@/components/bookings/AddBookingButton";
import { BookingCard } from "@/components/bookings/BookingCard";

export const metadata = { title: "Bookings" };

export default async function TripBookingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tripRes, bookingsRes, membersRes] = await Promise.all([
    getTripHeader(id),
    getBookings(id),
    getTripMembers(id),
  ]);

  if (!tripRes.success) {
    if (tripRes.error === "Trip not found.") notFound();
    return <LoadError message={tripRes.error} />;
  }
  if (!bookingsRes.success) return <LoadError message={bookingsRes.error} />;
  if (!membersRes.success) return <LoadError message={membersRes.error} />;

  const trip = tripRes.data;
  const bookings = bookingsRes.data;
  const session = await auth();
  const members = membersRes.data.map((m) => ({ id: m.userId, name: m.name ?? m.email }));
  const canEdit = trip.role === "OWNER" || trip.role === "EDITOR";

  return (
    <TripShell trip={trip} activeTab="bookings">
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display font-bold text-2xl">Bookings</h2>
          <AddBookingButton
            tripId={trip.id}
            destination={trip.destination}
            currency={trip.currency}
            canEdit={canEdit}
          />
        </div>

        {bookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500">
            {canEdit
              ? "No bookings yet. Add flights, stays, and confirmation numbers so they're easy to find."
              : "No bookings yet. You can add your own, and only you will see them."}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                destination={trip.destination}
                currency={trip.currency}
                members={members}
                currentUserId={session?.user?.id ?? null}
                canEdit={canEdit}
              />
            ))}
          </ul>
        )}
      </section>
    </TripShell>
  );
}
