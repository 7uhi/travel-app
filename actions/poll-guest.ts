"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { fail, type ActionResult } from "@/lib/action-result";
import {
  ballotProblem,
  GUEST_COOKIE,
  GUEST_COOKIE_MAX_AGE,
  guestKeyHash,
  MAX_GUESTS_PER_POLL,
} from "@/lib/poll-guests";
import { isPollOpen, MAX_GUEST_NAME_LENGTH, voteCount } from "@/lib/polls";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/report-error";
import { INVALID_INPUT, parseInput, pollVotesSchema } from "@/lib/schemas";
import { currentUserId } from "@/lib/session";
import type { SharedPoll } from "@/types";

/*
 * Voting through a poll's link, without an account. The token in the link is
 * the permission: it opens that one poll and nothing else on the trip.
 */

const LINK_OFF = "This link doesn't work anymore. Ask whoever sent it for a new one.";

/** What the link shows. A member gets `tripId` instead, to vote as themselves. */
export async function getSharedPoll(
  token: string,
): Promise<ActionResult<{ tripId: string } | { poll: SharedPoll }>> {
  if (typeof token !== "string" || !token) return fail(LINK_OFF);
  try {
    const [userId, jar] = await Promise.all([currentUserId(), cookies()]);
    const key = jar.get(GUEST_COOKIE)?.value;
    const poll = await prisma.tripPoll.findUnique({
      where: { shareToken: token },
      select: {
        tripId: true,
        question: true,
        multiple: true,
        closesAt: true,
        closesWhenAllVoted: true,
        createdBy: { select: { name: true } },
        guests: {
          where: { keyHash: key ? guestKeyHash(key) : "" },
          select: { name: true, votes: { select: { optionId: true } } },
        },
        options: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            label: true,
            votes: { select: { userId: true } },
            guestVotes: { select: { guestId: true } },
          },
        },
      },
    });
    if (!poll) return fail(LINK_OFF);

    if (userId) {
      const member = await prisma.tripMember.findUnique({
        where: { userId_tripId: { userId, tripId: poll.tripId } },
        select: { id: true },
      });
      if (member) return { success: true, data: { tripId: poll.tripId } };
    }

    const [guest] = poll.guests;
    return {
      success: true,
      data: {
        poll: {
          question: poll.question,
          multiple: poll.multiple,
          closesAt: poll.closesAt?.toISOString() ?? null,
          closesWhenAllVoted: poll.closesWhenAllVoted,
          open: isPollOpen(poll.closesAt, new Date()),
          askedBy: poll.createdBy?.name ?? null,
          options: poll.options.map((option) => ({
            id: option.id,
            label: option.label,
            count: voteCount(option),
          })),
          mine: guest
            ? { name: guest.name, optionIds: guest.votes.map((vote) => vote.optionId) }
            : null,
        },
      },
    };
  } catch (error) {
    reportError("getSharedPoll", error);
    return fail("Failed to load the poll. Please try again.");
  }
}

/**
 * Replaces this browser's votes on a shared poll; an empty list takes them
 * back and forgets the name.
 */
export async function setGuestVotes(
  token: string,
  name: string,
  optionIds: string[],
): Promise<ActionResult<{ optionIds: string[] }>> {
  const parsed = parseInput(pollVotesSchema, optionIds);
  if (!parsed || typeof token !== "string" || typeof name !== "string") {
    return fail(INVALID_INPUT);
  }
  const chosen = [...new Set(parsed)];
  const cleanName = name.replace(/\s+/g, " ").trim();
  if (chosen.length > 0 && !cleanName) return fail("Enter your name.");
  if (cleanName.length > MAX_GUEST_NAME_LENGTH) {
    return fail(`Your name must be ${MAX_GUEST_NAME_LENGTH} characters or fewer.`);
  }

  try {
    const jar = await cookies();
    const key = jar.get(GUEST_COOKIE)?.value ?? randomBytes(32).toString("base64url");
    const keyHash = guestKeyHash(key);

    const outcome = await prisma.$transaction(async (tx) => {
      // Waits for the poll closing or its link being turned off, and keeps
      // guests who vote together under the limit.
      const [poll] = await tx.$queryRaw<
        { id: string; tripId: string; multiple: boolean; closesAt: Date | null }[]
      >`
        SELECT id, "tripId", multiple, "closesAt" FROM "TripPoll" WHERE "shareToken" = ${token} FOR UPDATE`;
      if (!poll) return { error: LINK_OFF };
      const problem = await ballotProblem(tx, poll, chosen);
      if (problem) return { error: problem };

      const where = { pollId_keyHash: { pollId: poll.id, keyHash } };
      if (chosen.length === 0) {
        await tx.pollGuest.deleteMany({ where: { pollId: poll.id, keyHash } });
        return { tripId: poll.tripId };
      }
      const known = await tx.pollGuest.findUnique({ where, select: { id: true } });
      if (
        !known &&
        (await tx.pollGuest.count({ where: { pollId: poll.id } })) >= MAX_GUESTS_PER_POLL
      ) {
        return { error: "This poll has reached its limit for guest votes." };
      }
      const guest = await tx.pollGuest.upsert({
        where,
        create: { pollId: poll.id, keyHash, name: cleanName },
        update: { name: cleanName },
        select: { id: true },
      });
      await tx.pollGuestVote.deleteMany({ where: { guestId: guest.id } });
      await tx.pollGuestVote.createMany({
        data: chosen.map((optionId) => ({ optionId, guestId: guest.id })),
      });
      return { tripId: poll.tripId };
    });
    if ("error" in outcome) return fail(outcome.error!);

    jar.set(GUEST_COOKIE, key, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: GUEST_COOKIE_MAX_AGE,
    });
    revalidatePath(`/trips/${outcome.tripId}/ideas`);
    revalidatePath(`/vote/${token}`);
    return { success: true, data: { optionIds: chosen } };
  } catch (error) {
    reportError("setGuestVotes", error);
    return fail("Failed to save your vote. Please try again.");
  }
}
