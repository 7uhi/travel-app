import { reportError } from "@/lib/report-error";
import { currentUserId } from "@/lib/session";
import { tripVersion } from "@/lib/trip-version";

/**
 * Whether a trip changed, for its open pages (components/trip/LiveUpdates.tsx).
 * A route rather than a server action, because actions run one at a time and
 * hold up the page.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const userId = await currentUserId();
  if (!userId) return Response.json({}, { status: 401, headers });
  try {
    const version = await tripVersion(id, userId);
    return Response.json({ version }, { status: version ? 200 : 404, headers });
  } catch (error) {
    reportError("tripVersion", error);
    return Response.json({}, { status: 500, headers });
  }
}
