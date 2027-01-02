"use server";

import { randomBytes } from "node:crypto";

import { Prisma } from "../generated/prisma/client";
import { revalidatePath } from "next/cache";

import { fail, type ActionResult } from "@/lib/action-result";
import { parseIsoDateTime } from "@/lib/dates";
import { closePollsAllVoted } from "@/lib/membership";
import { ballotProblem } from "@/lib/poll-guests";
import {
  haveAllVoted,
  isPollOpen,
  MAX_OPTION_LENGTH,
  MAX_POLL_OPTIONS,
  MAX_QUESTION_LENGTH,
  MIN_POLL_OPTIONS,
  sortPolls,
} from "@/lib/polls";
import { prisma } from "@/lib/prisma";
import { notifyGroup } from "@/lib/reminders/push";
import { reportError } from "@/lib/report-error";
import {
  INVALID_INPUT,
  parseInput,
  pollClosingSchema,
  pollInputSchema,
  pollVotesSchema,
} from "@/lib/schemas";
import { currentUserId } from "@/lib/session";
import type { PollClosing, PollInput, TripPoll } from "@/types";

const MAX_POLLS_PER_TRIP = 50;
const MAX_DEADLINE_MS = 366 * 86_400_000;

const POLL_INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  guests: { select: { id: true, name: true }, orderBy: { createdAt: "asc" } },
  options: {
    orderBy: { position: "asc" },
    include: {
      votes: {
        select: {
          userId: true,
          user: { select: { id: true, name: true, image: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      guestVotes: { select: { guestId: true } },
    },
  },
} satisfies Prisma.TripPollInclude;

/** Lists a trip's polls, open ones first. Members only. */
export async function getPolls(tripId: string): Promise<ActionResult<TripPoll[]>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (!tripId) return fail("Trip id is required.");

  try {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, members: { some: { userId } } },
      select: {
        members: { where: { userId }, select: { role: true } },
        polls: { include: POLL_INCLUDE, orderBy: { createdAt: "desc" } },
      },
    });
    if (!trip) return fail("Trip not found.");

    const now = new Date();
    const canShare = trip.members[0]?.role !== "VIEWER";
    return {
      success: true,
      data: sortPolls(trip.polls.map((poll) => serializePoll(poll, now, canShare))),
    };
  } catch (error) {
    reportError("getPolls", error);
    return fail("Failed to load polls. Please try again.");
  }
}

/** Starts a poll. Requires OWNER or EDITOR membership. */
export async function createPoll(
  tripId: string,
  input: PollInput,
): Promise<ActionResult<{ id: string }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to edit this trip.");
  if (!tripId) return fail("Trip id is required.");

  const data = parseInput(pollInputSchema, input);
  if (!data) return fail(INVALID_INPUT);

  const question = data.question.trim();
  if (!question) return fail("Type a question first.");
  if (question.length > MAX_QUESTION_LENGTH) {
    return fail(`Question must be ${MAX_QUESTION_LENGTH} characters or fewer.`);
  }
  const labels = data.options.map((label) => label.trim()).filter(Boolean);
  if (labels.length < MIN_POLL_OPTIONS) return fail("Add at least two options.");
  if (labels.length > MAX_POLL_OPTIONS) {
    return fail(`A poll can have up to ${MAX_POLL_OPTIONS} options.`);
  }
  if (labels.some((label) => label.length > MAX_OPTION_LENGTH)) {
    return fail(`Options must be ${MAX_OPTION_LENGTH} characters or fewer.`);
  }
  if (new Set(labels.map((label) => label.toLowerCase())).size < labels.length) {
    return fail("Each option must be different.");
  }
  const closing = parseClosing(data.closing);
  if ("error" in closing) return fail(closing.error);

  try {
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        members: { where: { userId }, select: { role: true } },
        _count: { select: { polls: true } },
      },
    });
    const membership = trip?.members[0];
    // Non-members get the same answer as a missing trip: no existence leaks.
    if (!trip || !membership) return fail("Trip not found.");
    if (membership.role === "VIEWER") {
      return fail("You don't have permission to edit this trip.");
    }
    if (trip._count.polls >= MAX_POLLS_PER_TRIP) {
      return fail("This trip has a lot of polls already. Delete an old one first.");
    }

    const poll = await prisma.tripPoll.create({
      data: {
        question,
        multiple: data.multiple,
        ...closing,
        tripId,
        createdById: userId,
        options: { create: labels.map((label, position) => ({ label, position })) },
      },
      select: { id: true },
    });

    notifyGroup(tripId, userId);
    revalidatePath(`/trips/${tripId}/ideas`);
    return { success: true, data: poll };
  } catch (error) {
    reportError("createPoll", error);
    return fail("Failed to start the poll. Please try again.");
  }
}

/**
 * Replaces the caller's votes on a poll with the given options; an empty list
 * takes them back. Open to every trip member, viewers included.
 */
export async function setPollVotes(
  pollId: string,
  optionIds: string[],
): Promise<ActionResult<{ optionIds: string[] }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to vote.");
  if (!pollId) return fail("Poll id is required.");
  const parsed = parseInput(pollVotesSchema, optionIds);
  if (!parsed) return fail(INVALID_INPUT);
  const chosen = [...new Set(parsed)];

  try {
    const found = await prisma.tripPoll.findFirst({
      where: { id: pollId, trip: { members: { some: { userId } } } },
      select: { tripId: true },
    });
    if (!found) return fail("Poll not found.");

    let mayClose = false;
    const error = await prisma.$transaction(async (tx) => {
      // The member row serializes this person's own saves and waits for a
      // removal in progress; the poll row does the same for closing it, and
      // for two people casting the last votes at once.
      const member = await tx.$queryRaw<unknown[]>`
        SELECT id FROM "TripMember" WHERE "tripId" = ${found.tripId} AND "userId" = ${userId} FOR UPDATE`;
      const [poll] = await tx.$queryRaw<
        { multiple: boolean; closesAt: Date | null; closesWhenAllVoted: boolean }[]
      >`
        SELECT multiple, "closesAt", "closesWhenAllVoted" FROM "TripPoll" WHERE id = ${pollId} FOR UPDATE`;
      if (member.length === 0 || !poll) return "Poll not found.";
      const problem = await ballotProblem(tx, { ...poll, id: pollId }, chosen);
      if (problem) return problem;

      await tx.pollVote.deleteMany({
        where: { userId, option: { pollId }, optionId: { notIn: chosen } },
      });
      await tx.pollVote.createMany({
        data: chosen.map((optionId) => ({ optionId, userId })),
        skipDuplicates: true,
      });
      mayClose = poll.closesWhenAllVoted;
      if (mayClose) await closePollsAllVoted(tx, found.tripId);
      return null;
    });
    if (mayClose) notifyGroup(found.tripId, userId);

    revalidatePath(`/trips/${found.tripId}/ideas`);
    return error ? fail(error) : { success: true, data: { optionIds: chosen } };
  } catch (error) {
    reportError("setPollVotes", error);
    return fail("Failed to save your vote. Please try again.");
  }
}

/**
 * Changes how a poll's voting ends, which opens a closed poll again. Requires
 * OWNER or EDITOR membership.
 */
export async function setPollClosing(
  pollId: string,
  input: PollClosing,
): Promise<ActionResult<{ id: string }>> {
  const data = parseInput(pollClosingSchema, input);
  if (!data) return fail(INVALID_INPUT);
  const closing = parseClosing(data);
  if ("error" in closing) return fail(closing.error);
  return editPoll("setPollClosing", pollId, (id) =>
    prisma.$transaction(async (tx) => {
      // Waits for votes being saved, so the check below counts them.
      await tx.$queryRaw`SELECT id FROM "TripPoll" WHERE id = ${id} FOR UPDATE`;
      if (closing.closesWhenAllVoted) {
        const poll = await tx.tripPoll.findUniqueOrThrow({
          where: { id },
          select: {
            options: { select: { votes: { select: { userId: true } } } },
            trip: { select: { members: { select: { userId: true } } } },
          },
        });
        if (haveAllVoted(poll.options, poll.trip.members)) {
          return "Everyone has voted already. Pick another way to close it.";
        }
      }
      await tx.tripPoll.update({ where: { id }, data: closing });
      return null;
    }),
  );
}

/** Ends voting now. Requires OWNER or EDITOR membership. */
export async function closePoll(pollId: string): Promise<ActionResult<{ id: string }>> {
  return editPoll("closePoll", pollId, async (id, trip) => {
    const now = new Date();
    // A poll that already closed keeps the moment it did.
    await prisma.tripPoll.updateMany({
      where: { id, OR: [{ closesAt: null }, { closesAt: { gt: now } }] },
      data: { closesAt: now },
    });
    notifyGroup(trip.id, trip.userId);
    return null;
  });
}

/** Deletes a poll and its votes. Requires OWNER or EDITOR membership. */
export async function deletePoll(pollId: string): Promise<ActionResult<{ id: string }>> {
  return editPoll("deletePoll", pollId, async (id) => {
    await prisma.tripPoll.delete({ where: { id } });
    return null;
  });
}

/**
 * Turns on a poll's link, where anyone can vote as a guest, and returns its
 * path; the same one if it was on already. Requires OWNER or EDITOR membership.
 */
export async function sharePoll(pollId: string): Promise<ActionResult<{ path: string }>> {
  let path = "";
  const result = await editPoll("sharePoll", pollId, async (id) => {
    await prisma.tripPoll.updateMany({
      where: { id, shareToken: null },
      data: { shareToken: randomBytes(24).toString("base64url") },
    });
    const { shareToken } = await prisma.tripPoll.findUniqueOrThrow({
      where: { id },
      select: { shareToken: true },
    });
    path = `/vote/${shareToken}`;
    return null;
  });
  return result.success ? { success: true, data: { path } } : result;
}

/** Stops a poll's link from working. Votes cast through it stay. */
export async function stopSharingPoll(pollId: string): Promise<ActionResult<{ id: string }>> {
  return editPoll("stopSharingPoll", pollId, async (id) => {
    await prisma.tripPoll.update({ where: { id }, data: { shareToken: null } });
    return null;
  });
}

/** Takes a guest and their votes off a poll. Requires OWNER or EDITOR membership. */
export async function removePollGuest(
  pollId: string,
  guestId: string,
): Promise<ActionResult<{ id: string }>> {
  if (typeof guestId !== "string") return fail(INVALID_INPUT);
  return editPoll("removePollGuest", pollId, async (id) => {
    await prisma.pollGuest.deleteMany({ where: { id: guestId, pollId: id } });
    return null;
  });
}

/* ------------------------------------------------------------------ */
/* Helpers (module-private: "use server" files may only export          */
/* async functions and types)                                           */
/* ------------------------------------------------------------------ */

/**
 * Runs a change on a poll after checking the caller may edit its trip. The
 * change returns why it was refused, or null.
 */
async function editPoll(
  name: string,
  pollId: string,
  change: (id: string, trip: { id: string; userId: string }) => Promise<string | null>,
): Promise<ActionResult<{ id: string }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to edit this trip.");
  if (typeof pollId !== "string" || !pollId) return fail("Poll id is required.");

  try {
    const poll = await prisma.tripPoll.findUnique({
      where: { id: pollId },
      select: {
        tripId: true,
        trip: { select: { members: { where: { userId }, select: { role: true } } } },
      },
    });
    const membership = poll?.trip.members[0];
    if (!poll || !membership) return fail("Poll not found.");
    if (membership.role === "VIEWER") {
      return fail("You don't have permission to edit this trip.");
    }

    const refused = await change(pollId, { id: poll.tripId, userId });
    if (refused) return fail(refused);

    revalidatePath(`/trips/${poll.tripId}/ideas`);
    return { success: true, data: { id: pollId } };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      // Deleted between the check and the change.
      return fail("Poll not found.");
    }
    reportError(name, error);
    return fail("Failed to update the poll. Please try again.");
  }
}

function parseClosing(
  closing: PollClosing,
): { closesAt: Date | null; closesWhenAllVoted: boolean } | { error: string } {
  if (closing.when !== "deadline") {
    return { closesAt: null, closesWhenAllVoted: closing.when === "allVoted" };
  }
  const closesAt = parseIsoDateTime(closing.closesAt);
  if (!closesAt) return { error: "Pick a valid day for the deadline." };
  const ahead = closesAt.getTime() - Date.now();
  if (ahead <= 0) return { error: "The deadline must be in the future." };
  if (ahead > MAX_DEADLINE_MS) {
    return { error: "The deadline must be within a year." };
  }
  return { closesAt, closesWhenAllVoted: false };
}

function serializePoll(
  poll: Prisma.TripPollGetPayload<{ include: typeof POLL_INCLUDE }>,
  now: Date,
  canShare: boolean,
): TripPoll {
  return {
    id: poll.id,
    tripId: poll.tripId,
    question: poll.question,
    multiple: poll.multiple,
    closesAt: poll.closesAt?.toISOString() ?? null,
    closesWhenAllVoted: poll.closesWhenAllVoted,
    open: isPollOpen(poll.closesAt, now),
    createdBy: poll.createdBy,
    sharePath: canShare && poll.shareToken ? `/vote/${poll.shareToken}` : null,
    guests: poll.guests,
    options: poll.options.map(({ id, label, votes, guestVotes }) => ({
      id,
      label,
      votes,
      guestVotes,
    })),
  };
}
