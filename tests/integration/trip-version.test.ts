import { describe, expect, it } from "vitest";

import { GET } from "@/app/api/trips/[id]/version/route";
import { saveMyProfile, saveMyTripPreferences } from "@/actions/preferences";
import { prisma } from "@/lib/prisma";
import { tripVersion } from "@/lib/trip-version";

import { seedActivity, seedExpense, seedTripWithRoles, seedUser } from "./factories";
import { actAs } from "./helpers";

describe("a trip's version", () => {
  it("changes with everything the group can see, and only then", async () => {
    const { trip, owner, editor, viewer } = await seedTripWithRoles();
    const tripId = trip.id;
    const activity = await seedActivity(trip.days[0].id);
    const idea = await prisma.activityIdea.create({ data: { tripId, title: "Fado" } });
    const poll = await prisma.tripPoll.create({
      data: { tripId, question: "Where?", options: { create: { label: "Here", position: 0 } } },
      include: { options: true },
    });
    const optionId = poll.options[0].id;
    actAs(editor.id);

    const writes: Record<string, () => Promise<unknown>> = {
      trip: () => prisma.trip.update({ where: { id: tripId }, data: { title: "New" } }),
      role: () => prisma.tripMember.updateMany({ where: { userId: viewer.id }, data: { role: "EDITOR" } }),
      day: () => prisma.tripDay.create({ data: { tripId, date: new Date("2030-06-09") } }),
      activity: () => prisma.activity.update({ where: { id: activity.id }, data: { cost: 5 } }),
      idea: () => prisma.activityIdea.update({ where: { id: idea.id }, data: { title: "Fado!" } }),
      vote: () => prisma.activityVote.create({ data: { ideaId: idea.id, userId: editor.id } }),
      "vote taken back": () => prisma.activityVote.deleteMany({ where: { ideaId: idea.id } }),
      comment: () =>
        prisma.activity.update({
          where: { id: activity.id },
          data: { conversation: { create: { tripId, comments: { create: { text: "Hi" } } } } },
        }),
      "second comment": async () => {
        const { id } = await prisma.conversation.findFirstOrThrow({ where: { tripId } });
        await prisma.comment.create({ data: { conversationId: id, text: "Hello" } });
      },
      "comment deleted": () => prisma.comment.deleteMany({ where: { text: "Hello" } }),
      poll: () => prisma.tripPoll.update({ where: { id: poll.id }, data: { closesAt: new Date() } }),
      "poll option": () => prisma.pollOption.create({ data: { pollId: poll.id, label: "There", position: 1 } }),
      "poll vote": () => prisma.pollVote.create({ data: { optionId, userId: editor.id } }),
      "guest vote": () =>
        prisma.pollGuest.create({
          data: { pollId: poll.id, name: "Gus", keyHash: "x", votes: { create: { optionId } } },
        }),
      "guest vote changed": () => prisma.pollGuestVote.deleteMany({ where: { optionId } }),
      booking: () =>
        prisma.booking.create({ data: { tripId, type: "OTHER", title: "Tour", createdById: owner.id } }),
      packing: () => prisma.packingItem.create({ data: { tripId, name: "Tent" } }),
      availability: () =>
        prisma.availabilityDay.create({
          data: { tripId, userId: editor.id, date: new Date("2030-06-01") },
        }),
      expense: () =>
        seedExpense({ tripId, paidById: owner.id, splits: [{ userId: owner.id, amountCents: 100 }] }),
      split: () => prisma.expenseSplit.updateMany({ data: { amountCents: 200 } }),
      repayment: () =>
        prisma.settlement.create({
          data: { tripId, fromUserId: editor.id, toUserId: owner.id, amountCents: 100 },
        }),
      profile: () => saveMyProfile({}),
      "trip answers": () => saveMyTripPreferences(tripId, {}),
      "AI setting": () => prisma.tripAiSetting.create({ data: { tripId } }),
    };

    let before = await tripVersion(tripId, owner.id);
    for (const [name, write] of Object.entries(writes)) {
      await write();
      const after = await tripVersion(tripId, owner.id);
      expect(after, name).not.toBe(before);
      expect(await tripVersion(tripId, owner.id), name).toBe(after);
      before = after;
    }
  });

  it("stays the same for other trips and other people's private things", async () => {
    const { trip, owner, viewer } = await seedTripWithRoles();
    const other = await seedTripWithRoles();
    const before = await tripVersion(trip.id, owner.id);
    await seedActivity(other.trip.days[0].id);
    await prisma.booking.create({
      data: { tripId: trip.id, type: "OTHER", title: "Mine", ownerId: viewer.id, createdById: viewer.id },
    });
    await prisma.packingItem.create({ data: { tripId: trip.id, name: "Mine", ownerId: viewer.id } });
    expect(await tripVersion(trip.id, owner.id)).toBe(before);
    expect(await tripVersion(trip.id, viewer.id)).not.toBe(before);
  });

  it("is only for the trip's members", async () => {
    const { trip, viewer } = await seedTripWithRoles();
    const ask = () => GET(new Request("http://localhost"), { params: Promise.resolve({ id: trip.id }) });
    actAs(null);
    expect((await ask()).status).toBe(401);
    actAs((await seedUser()).id);
    expect((await ask()).status).toBe(404);
    actAs(viewer.id);
    expect(await (await ask()).json()).toEqual({ version: await tripVersion(trip.id, viewer.id) });
  });
});
