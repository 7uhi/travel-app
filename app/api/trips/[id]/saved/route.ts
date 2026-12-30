import { getBookings } from "@/actions/bookings";
import { getTripById } from "@/actions/trip";
import type { SavedTrip } from "@/lib/saved-trips";
import { currentUserId } from "@/lib/session";

/**
 * What a browser keeps of a trip to show without internet (lib/saved-trips.ts).
 * It stays on the device, so it's only what that page shows. A route rather
 * than a server action, because actions run one at a time and hold up the page.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const userId = await currentUserId();
  if (!userId) return Response.json({}, { status: 401 });

  const [tripRes, bookingsRes] = await Promise.all([getTripById(id), getBookings(id)]);
  if (!tripRes.success) {
    const missing = tripRes.error === "Trip not found.";
    return Response.json({}, { status: missing ? 404 : 500 });
  }
  // The copy from last time is better than one without the flights.
  if (!bookingsRes.success) return Response.json({}, { status: 500 });

  const { title, destination, startDate, endDate, currency, days } = tripRes.data;
  const saved: SavedTrip = {
    id,
    userId,
    savedAt: new Date().toISOString(),
    title,
    destination,
    startDate,
    endDate,
    currency,
    days,
    bookings: bookingsRes.data,
  };
  return Response.json(saved, { headers: { "Cache-Control": "private, no-store" } });
}
