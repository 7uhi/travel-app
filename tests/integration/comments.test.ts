import { describe, expect, it } from "vitest";

import { deleteIdea, promoteIdea } from "@/actions/activity-ideas";
import { addComment, deleteComment, getCommentCounts, openComments } from "@/actions/comments";
import { deleteActivity } from "@/actions/trip";
import type { ActionResult } from "@/lib/action-result";
import { MAX_COMMENT_LENGTH } from "@/lib/comments";
import { lockTrip, removeFromTrip } from "@/lib/membership";
import { prisma } from "@/lib/prisma";

import { seedActivity, seedMember, seedTripWithRoles, seedUser } from "./factories";
import { actAs, actInTurn, holdOpen, untilBlocked } from "./helpers";

async function dataOf<T>(action: Promise<ActionResult<T>>): Promise<T> {
  const result = await action;
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function seed() {
  const roles = await seedTripWithRoles();
  const activity = await seedActivity(roles.trip.days[0].id);
  const idea = await prisma.activityIdea.create({
    data: { tripId: roles.trip.id, title: "Fado night" },
  });
  return { ...roles, activity, idea, onActivity: { activityId: activity.id }, onIdea: { ideaId: idea.id } };
}

describe("commenting", () => {
  it("is open to everyone on the trip, viewers included, and nobody else", async () => {
    const { trip, owner, viewer, outsider, activity, onActivity } = await seed();
    actAs(viewer.id);
    await dataOf(addComment(onActivity, "  Is it crowded?  "));
    actAs(owner.id);
    expect(await dataOf(addComment(onActivity, "Not at 8"))).toMatchObject([
      { text: "Is it crowded?", author: { name: "Vera Viewer" }, isNew: true },
      { text: "Not at 8", author: { name: "Olivia Owner" }, isNew: false },
    ]);
    expect(await dataOf(getCommentCounts(trip.id))).toEqual({
      [activity.id]: { total: 2, unread: 0 },
    });

    for (const who of [outsider.id, null]) {
      actAs(who);
      for (const attempt of [
        addComment(onActivity, "Hi"),
        openComments(onActivity),
        getCommentCounts(trip.id),
      ]) {
        expect(await attempt).toMatchObject({ success: false });
      }
    }
    expect(await prisma.comment.count()).toBe(2);
  });

  it("checks what it's given", async () => {
    const { owner, activity, idea, onActivity } = await seed();
    actAs(owner.id);
    const long = "x".repeat(MAX_COMMENT_LENGTH + 1);
    expect(await addComment(onActivity, " \n ")).toMatchObject({ error: "Write a comment first." });
    expect(await addComment(onActivity, long)).toMatchObject({ success: false });
    const both = { activityId: activity.id, ideaId: idea.id };
    expect(await addComment(both, "Hi")).toMatchObject({ success: false });
    expect(await addComment({ activityId: "missing" }, "Hi")).toMatchObject({ success: false });
    expect(await prisma.conversation.count()).toBe(0);
  });

  it("keeps two first comments sent together in one conversation", async () => {
    const { owner, viewer, onIdea } = await seed();
    actInTurn(owner.id, viewer.id);
    await Promise.all([dataOf(addComment(onIdea, "One")), dataOf(addComment(onIdea, "Two"))]);
    actAs(owner.id);
    expect(await dataOf(openComments(onIdea))).toHaveLength(2);
    expect(await prisma.conversation.count()).toBe(1);
  });

  it("refuses someone being removed at that moment", async () => {
    const { trip, viewer, onActivity } = await seed();
    const commit = await holdOpen(async (tx) => {
      await lockTrip(tx, trip.id);
      await removeFromTrip(tx, trip.id, viewer.id);
    });
    actAs(viewer.id);
    const attempt = addComment(onActivity, "Hi");
    await untilBlocked(1, attempt);
    await commit();
    expect(await attempt).toMatchObject({ success: false });
    expect(await prisma.comment.count()).toBe(0);
  });
});

describe("reading", () => {
  it("counts new comments until they're opened, and none from before joining", async () => {
    const { trip, owner, editor, activity, onActivity } = await seed();
    actAs(owner.id);
    await dataOf(addComment(onActivity, "One"));
    await dataOf(addComment(onActivity, "Two"));
    const late = await seedUser();
    await seedMember(trip.id, late.id, "VIEWER");

    const unread = async (userId: string) => {
      actAs(userId);
      return (await dataOf(getCommentCounts(trip.id)))[activity.id].unread;
    };
    expect(await unread(owner.id)).toBe(0);
    expect(await unread(late.id)).toBe(0);
    expect(await unread(editor.id)).toBe(2);
    expect((await dataOf(openComments(onActivity))).map((c) => c.isNew)).toEqual([true, true]);
    expect((await dataOf(openComments(onActivity))).map((c) => c.isNew)).toEqual([false, false]);
    expect(await unread(editor.id)).toBe(0);
    actAs(owner.id);
    await dataOf(addComment(onActivity, "Three"));
    expect(await unread(editor.id)).toBe(1);
  });
});

describe("deleting", () => {
  it("is for the author and the trip's owner", async () => {
    const { owner, editor, viewer, outsider, onActivity } = await seed();
    actAs(viewer.id);
    const [first] = await dataOf(addComment(onActivity, "One"));
    const [, second] = await dataOf(addComment(onActivity, "Two"));

    for (const who of [editor.id, outsider.id, null]) {
      actAs(who);
      expect(await deleteComment(first.id)).toMatchObject({ success: false });
    }
    actAs(editor.id);
    expect((await dataOf(openComments(onActivity))).map((c) => c.canDelete)).toEqual([false, false]);
    actAs(viewer.id);
    await dataOf(deleteComment(first.id));
    actAs(owner.id);
    await dataOf(deleteComment(second.id));
    expect(await prisma.comment.count()).toBe(0);
  });
});

describe("an idea that joins the plan", () => {
  it("shares its comments with the activity, until both are gone", async () => {
    const { trip, owner, idea, onIdea } = await seed();
    actAs(owner.id);
    await dataOf(addComment(onIdea, "Book early"));
    const { activityId } = await dataOf(promoteIdea(idea.id, trip.days[0].id, { title: "Fado" }));
    await dataOf(addComment({ activityId }, "Booked"));

    expect(await dataOf(getCommentCounts(trip.id))).toMatchObject({
      [idea.id]: { total: 2 },
      [activityId]: { total: 2 },
    });
    await dataOf(deleteIdea(idea.id));
    expect(await dataOf(openComments({ activityId }))).toHaveLength(2);
    await dataOf(deleteActivity(activityId));
    expect(await prisma.conversation.count()).toBe(0);
    expect(await prisma.comment.count()).toBe(0);
  });

  it("does so when the first comment comes later", async () => {
    const { trip, owner, idea, onIdea } = await seed();
    actAs(owner.id);
    const { activityId } = await dataOf(promoteIdea(idea.id, trip.days[0].id, { title: "Fado" }));
    await dataOf(addComment({ activityId }, "Booked"));
    expect(await dataOf(openComments(onIdea))).toMatchObject([{ text: "Booked" }]);
  });
});
