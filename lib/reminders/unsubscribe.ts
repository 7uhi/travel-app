import { createHmac, timingSafeEqual } from "node:crypto";

import { prisma } from "@/lib/prisma";

/*
 * Unsubscribe links work without signing in, so each carries a signature that
 * only the server can make. It allows exactly one thing: turning that person's
 * trip emails off.
 */

function sign(userId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`trip-emails-off:${userId}`)
    .digest("base64url");
}

/** The link's query string, shared by the page and the one-click endpoint. */
export function unsubscribeQuery(userId: string, secret: string): string {
  return new URLSearchParams({ user: userId, token: sign(userId, secret) }).toString();
}

/** The person a link belongs to, or null when it was altered or is outdated. */
export function verifyUnsubscribe(user: unknown, token: unknown): string | null {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || typeof user !== "string" || typeof token !== "string") return null;
  const expected = Buffer.from(sign(user, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given)
    ? user
    : null;
}

/** Safe to repeat, and quiet about accounts that no longer exist. */
export async function turnTripEmailsOff(userId: string): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId, tripEmailsOffAt: null },
    data: { tripEmailsOffAt: new Date() },
  });
}
