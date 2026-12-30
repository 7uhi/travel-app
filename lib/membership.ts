import type { Prisma } from "../generated/prisma/client";

import { currencyUnitCents } from "@/lib/currencies";
import { haveAllVoted } from "@/lib/polls";
import { computeBalances, roundBalances } from "@/lib/split";

/*
 * Membership building blocks shared by the member actions (leave, remove,
 * demote) and account deletion. Kept out of the "use server" action files so
 * none of them is exposed as a callable server action.
 */

export type Tx = Prisma.TransactionClient;

/** Serializes membership changes and repayments on one trip. */
export async function lockTrip(tx: Tx, tripId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${tripId} FOR UPDATE`;
}

/**
 * A member's net balance on the trip in cents (positive = is owed), exactly
 * as the Expenses tab shows it: the whole trip's balances rounded to whole
 * currency units (see roundBalances). Gating on the raw figure would refuse
 * someone the tab shows as settled over a fraction of a yen nobody can pay.
 */
export async function balanceOf(
  tx: Tx,
  tripId: string,
  userId: string,
  currency: string,
): Promise<number> {
  const expenses = await tx.expense.findMany({
    where: { tripId },
    select: {
      paidById: true,
      amountCents: true,
      splits: { select: { userId: true, amountCents: true } },
    },
  });
  const settlements = await tx.settlement.findMany({
    where: { tripId },
    select: { fromUserId: true, toUserId: true, amountCents: true },
  });
  return (
    roundBalances(
      computeBalances({ expenses, settlements }),
      currencyUnitCents(currency),
    ).get(userId) ?? 0
  );
}

/**
 * Takes someone off a trip. The ledger stays untouched (see the note at the
 * top of actions/members.ts); what was only theirs on this trip goes with
 * them — availability, trip preference answers, idea and poll votes, private
 * bookings, and their personal packing list — shared packing items they'd
 * claimed become unclaimed, and invite links they created stop working.
 */
export async function removeFromTrip(
  tx: Tx,
  tripId: string,
  userId: string,
): Promise<void> {
  await tx.tripMember.delete({ where: { userId_tripId: { userId, tripId } } });
  await tx.availabilityDay.deleteMany({ where: { tripId, userId } });
  await tx.tripPreference.deleteMany({ where: { tripId, userId } });
  await tx.tripEmailItem.deleteMany({ where: { tripId, userId } });
  await tx.activityVote.deleteMany({ where: { userId, idea: { tripId } } });
  await tx.conversationRead.deleteMany({ where: { userId, conversation: { tripId } } });
  await tx.pollVote.deleteMany({ where: { userId, option: { poll: { tripId } } } });
  await closePollsAllVoted(tx, tripId);
  await tx.booking.deleteMany({ where: { tripId, ownerId: userId } });
  await tx.packingItem.deleteMany({ where: { tripId, ownerId: userId } });
  await tx.packingItem.updateMany({
    where: { tripId, assigneeId: userId },
    data: { assigneeId: null },
  });
  await revokeInvitesBy(tx, tripId, userId);
}

/**
 * Closes the trip's polls that end once everyone has voted, where that is now
 * so: after a vote, or when the last person who hadn't voted leaves.
 */
export async function closePollsAllVoted(tx: Tx, tripId: string): Promise<void> {
  // Locked in a statement of its own, so the update below sees the votes and
  // removals of whoever held these rows before.
  await tx.$queryRaw`
    SELECT id FROM "TripPoll"
    WHERE "tripId" = ${tripId} AND "closesWhenAllVoted" AND "closesAt" IS NULL
    ORDER BY id FOR UPDATE`;
  const waiting = await tx.tripPoll.findMany({
    where: { tripId, closesWhenAllVoted: true, closesAt: null },
    select: { id: true, options: { select: { votes: { select: { userId: true } } } } },
  });
  if (waiting.length === 0) return;
  const members = await tx.tripMember.findMany({ where: { tripId }, select: { userId: true } });
  const done = waiting.filter(({ options }) => haveAllVoted(options, members));
  await tx.tripPoll.updateMany({
    where: { id: { in: done.map((poll) => poll.id) } },
    data: { closesAt: new Date() },
  });
}

/** Revokes the still-active invite links a member created on a trip. */
export async function revokeInvitesBy(
  tx: Tx,
  tripId: string,
  userId: string,
): Promise<void> {
  await tx.invite.updateMany({
    where: { tripId, createdBy: userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
