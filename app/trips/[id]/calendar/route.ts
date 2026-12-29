import { getBookings } from "@/actions/bookings";
import { getTripById } from "@/actions/trip";
import { icsFilename, tripToIcs } from "@/lib/calendar";

/**
 * Downloads the trip as an .ics file. A route rather than a file built in the
 * browser, because phones hand a text/calendar response to their calendar app.
 * getTripById does the membership check; signed-out visitors never get here
 * (proxy.ts sends them to sign in).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const result = await getTripById(id);
  if (!result.success) {
    const missing = result.error === "Trip not found.";
    return new Response(result.error, { status: missing ? 404 : 500 });
  }

  const bookings = await getBookings(id);
  // Better no file than one that silently leaves the flights out.
  if (!bookings.success) return new Response(bookings.error, { status: 500 });

  const ics = tripToIcs(result.data, bookings.data, new Date());
  if (ics === null) {
    return new Response("This trip has no dates yet.", { status: 404 });
  }
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFilename(result.data.title)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
