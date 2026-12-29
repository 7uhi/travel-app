import { turnTripEmailsOff, verifyUnsubscribe } from "@/lib/reminders/unsubscribe";

/**
 * The unsubscribe button mail apps show themselves (RFC 8058). POST only:
 * mail scanners open links, and that must not unsubscribe anyone.
 */
export async function POST(request: Request) {
  const query = new URL(request.url).searchParams;
  const userId = verifyUnsubscribe(query.get("user"), query.get("token"));
  if (!userId) return new Response("This link is no longer valid.", { status: 400 });
  await turnTripEmailsOff(userId);
  return new Response("You won't get trip emails anymore.");
}
