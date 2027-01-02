"use server";

import { Prisma } from "../generated/prisma/client";
import { revalidatePath } from "next/cache";

import { fail, type ActionResult } from "@/lib/action-result";
import { MAX_COMMENT_LENGTH, MAX_COMMENTS, unreadComments } from "@/lib/comments";
import { lockTrip, type Tx } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { notifyGroup } from "@/lib/reminders/push";
import { reportError } from "@/lib/report-error";
import {
  commentTargetSchema,
  commentTextSchema,
  idSchema,
  INVALID_INPUT,
  parseInput,
} from "@/lib/schemas";
import { currentUserId } from "@/lib/session";
import type { CommentCounts, CommentTarget, TripComment } from "@/types";

/*
 * Comments on activities and ideas. Everyone on the trip can read and write
 * them, viewers included. People delete their own; the owner deletes any.
 */

const GONE = "This was just deleted. Refresh the page to see the latest.";

/** How many comments each of a trip's activities and ideas has. Members only. */
export async function getCommentCounts(tripId: string): Promise<ActionResult<CommentCounts>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (!parseInput(idSchema, tripId)) return fail(INVALID_INPUT);

  try {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, members: { some: { userId } } },
      select: {
        members: { where: { userId }, select: { createdAt: true } },
        conversations: {
          where: { comments: { some: {} } },
          select: {
            activities: { select: { id: true } },
            ideas: { select: { id: true } },
            comments: { select: { authorId: true, createdAt: true } },
            reads: { where: { userId }, select: { readAt: true } },
          },
        },
      },
    });
    if (!trip) return fail("Trip not found.");

    const joinedAt = trip.members[0].createdAt;
    const counts: CommentCounts = {};
    for (const { activities, ideas, comments, reads } of trip.conversations) {
      const readAt = reads[0]?.readAt;
      const count = {
        total: comments.length,
        unread: unreadComments(comments, { userId, joinedAt, readAt }).length,
      };
      for (const { id } of [...activities, ...ideas]) counts[id] = count;
    }
    return { success: true, data: counts };
  } catch (error) {
    reportError("getCommentCounts", error);
    return fail("Failed to load comments. Please try again.");
  }
}

/** The comments on an activity or idea, oldest first. The caller has now read them. */
export async function openComments(target: CommentTarget): Promise<ActionResult<TripComment[]>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  const about = parseInput(commentTargetSchema, target);
  if (!about) return fail(INVALID_INPUT);

  try {
    const found = await findTarget(prisma, about, userId);
    if (!found) return fail(GONE);
    if (!found.conversationId) return { success: true, data: [] };
    const comments = await readComments(prisma, found.conversationId, found.member);
    if (comments.some((comment) => comment.isNew)) revalidateTrip(found.tripId);
    return { success: true, data: comments };
  } catch (error) {
    reportError("openComments", error);
    return fail("Failed to load comments. Please try again.");
  }
}

/** Adds a comment and returns the whole conversation, now read. Any member. */
export async function addComment(
  target: CommentTarget,
  text: string,
): Promise<ActionResult<TripComment[]>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to comment.");
  const about = parseInput(commentTargetSchema, target);
  const typed = parseInput(commentTextSchema, text);
  if (!about || typed === null) return fail(INVALID_INPUT);
  const clean = typed.trim();
  if (!clean) return fail("Write a comment first.");
  if (clean.length > MAX_COMMENT_LENGTH) {
    return fail(`Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const before = await findTarget(tx, about, userId);
      if (!before) return { error: GONE };
      // Then once more under the lock: two first comments must share one
      // conversation, and someone just removed can't add theirs.
      await lockTrip(tx, before.tripId);
      const found = await findTarget(tx, about, userId);
      if (!found) return { error: GONE };

      let { conversationId } = found;
      if (!conversationId) {
        const data = { conversation: { create: { tripId: found.tripId } } };
        const select = { conversationId: true };
        ({ conversationId } =
          "activityId" in about
            ? await tx.activity.update({ where: { id: about.activityId }, data, select })
            : await tx.activityIdea.update({ where: { id: about.ideaId }, data, select }));
      }
      const id = conversationId!;
      if ((await tx.comment.count({ where: { conversationId: id } })) >= MAX_COMMENTS) {
        return { error: "There are a lot of comments here already. Delete some first." };
      }
      await tx.comment.create({ data: { conversationId: id, authorId: userId, text: clean } });
      return { tripId: found.tripId, comments: await readComments(tx, id, found.member) };
    });
    if ("error" in outcome) return fail(outcome.error!);

    notifyGroup(outcome.tripId, userId);
    revalidateTrip(outcome.tripId);
    return { success: true, data: outcome.comments };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2003" || error.code === "P2025")
    ) {
      // What it's about was deleted meanwhile.
      return fail(GONE);
    }
    reportError("addComment", error);
    return fail("Failed to add your comment. Please try again.");
  }
}

/** Deletes a comment: its author's to do, or the trip owner's. */
export async function deleteComment(commentId: string): Promise<ActionResult<{ id: string }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to delete a comment.");
  if (!parseInput(idSchema, commentId)) return fail(INVALID_INPUT);

  try {
    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: {
        authorId: true,
        conversation: {
          select: {
            tripId: true,
            trip: { select: { members: { where: { userId }, select: MEMBER_SELECT } } },
          },
        },
      },
    });
    const member = comment?.conversation.trip.members[0];
    // Non-members get the same answer as a missing comment: no existence leaks.
    if (!comment || !member) return fail("Comment not found.");
    if (!mayDelete(comment, member)) return fail("You can only delete your own comments.");

    // Not `delete`: deleted twice is as good as once.
    await prisma.comment.deleteMany({ where: { id: commentId } });
    revalidateTrip(comment.conversation.tripId);
    return { success: true, data: { id: commentId } };
  } catch (error) {
    reportError("deleteComment", error);
    return fail("Failed to delete the comment. Please try again.");
  }
}

/* ------------------------------------------------------------------ */
/* Helpers (module-private)                                             */
/* ------------------------------------------------------------------ */

const MEMBER_SELECT = {
  userId: true,
  role: true,
  createdAt: true,
} satisfies Prisma.TripMemberSelect;

type Member = Prisma.TripMemberGetPayload<{ select: typeof MEMBER_SELECT }>;

const mayDelete = (comment: { authorId: string | null }, member: Member) =>
  member.role === "OWNER" || comment.authorId === member.userId;

/** The activity or idea, or null when it's gone or on someone else's trip. */
async function findTarget(
  db: Tx,
  about: CommentTarget,
  userId: string,
): Promise<{ tripId: string; conversationId: string | null; member: Member } | null> {
  const trip = {
    select: { id: true, members: { where: { userId }, select: MEMBER_SELECT } },
  };
  let conversationId, on;
  if ("activityId" in about) {
    const activity = await db.activity.findUnique({
      where: { id: about.activityId },
      select: { conversationId: true, tripDay: { select: { trip } } },
    });
    conversationId = activity?.conversationId;
    on = activity?.tripDay.trip;
  } else {
    const idea = await db.activityIdea.findUnique({
      where: { id: about.ideaId },
      select: { conversationId: true, trip },
    });
    conversationId = idea?.conversationId;
    on = idea?.trip;
  }
  const member = on?.members[0];
  return on && member ? { tripId: on.id, conversationId: conversationId ?? null, member } : null;
}

/** Loads a conversation for a member and marks it read up to its newest comment. */
async function readComments(
  db: Tx,
  conversationId: string,
  member: Member,
): Promise<TripComment[]> {
  const { userId } = member;
  const comments = await db.comment.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { author: { select: { id: true, name: true, image: true } } },
  });
  const key = { conversationId_userId: { conversationId, userId } };
  const read = await db.conversationRead.findUnique({ where: key });
  const unread = new Set(
    unreadComments(comments, { userId, joinedAt: member.createdAt, readAt: read?.readAt }),
  );
  const readAt = comments.at(-1)?.createdAt;
  if (unread.size > 0 && readAt) {
    await db.conversationRead.upsert({
      where: key,
      create: { conversationId, userId, readAt },
      update: { readAt },
    });
  }
  return comments.map((comment) => ({
    id: comment.id,
    text: comment.text,
    createdAt: comment.createdAt.toISOString(),
    author: comment.author,
    isNew: unread.has(comment),
    canDelete: mayDelete(comment, member),
  }));
}

/** Both pages, since an idea shares its comments with the activity made from it. */
function revalidateTrip(tripId: string): void {
  revalidatePath(`/trips/${tripId}`);
  revalidatePath(`/trips/${tripId}/ideas`);
}
