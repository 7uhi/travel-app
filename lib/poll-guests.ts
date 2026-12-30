import { createHash } from "node:crypto";

import type { Tx } from "@/lib/membership";
import { isPollOpen } from "@/lib/polls";

/** Holds the key that lets a browser change the votes it cast without an account. */
export const GUEST_COOKIE = "roam.poll-guest";
export const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 180;

/** Stops a leaked link from filling a poll with made-up voters. */
export const MAX_GUESTS_PER_POLL = 50;

/** Only the hash is stored, so the database can't be used to vote as a guest. */
export const guestKeyHash = (key: string) =>
  createHash("sha256").update(key).digest("base64url");

/**
 * Why a vote can't be saved, or null. Call it with the poll's row locked, so
 * it can't close meanwhile.
 */
export async function ballotProblem(
  tx: Tx,
  poll: { id: string; multiple: boolean; closesAt: Date | null },
  chosen: string[],
): Promise<string | null> {
  if (!isPollOpen(poll.closesAt, new Date())) return "Voting has closed.";
  if (!poll.multiple && chosen.length > 1) return "Pick one option.";
  const valid = await tx.pollOption.count({
    where: { pollId: poll.id, id: { in: chosen } },
  });
  return valid === chosen.length ? null : "That option isn't in this poll.";
}
