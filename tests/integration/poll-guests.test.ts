import { describe, expect, it } from "vitest";

import { getSharedPoll, setGuestVotes } from "@/actions/poll-guest";
import {
  closePoll,
  createPoll,
  getPolls,
  removePollGuest,
  setPollVotes,
  sharePoll,
  stopSharingPoll,
} from "@/actions/polls";
import { MAX_GUESTS_PER_POLL } from "@/lib/poll-guests";
import { prisma } from "@/lib/prisma";
import type { PollInput } from "@/types";

import { seedTripWithRoles } from "./factories";
import { actAs, cookieJar, holdOpen, untilBlocked } from "./helpers";

/** A shared poll started by the trip's editor, viewed by nobody signed in. */
async function seedShared(data: Partial<PollInput> = {}) {
  const seed = await seedTripWithRoles();
  actAs(seed.editor.id);
  const created = await createPoll(seed.trip.id, {
    question: "Where should we stay?",
    options: ["Cabin", "Hotel"],
    multiple: false,
    closing: { when: "manual" },
    ...data,
  });
  if (!created.success) throw new Error(created.error);
  const pollId = created.data.id;
  const shared = await sharePoll(pollId);
  if (!shared.success) throw new Error(shared.error);
  const [cabin, hotel] = (
    await prisma.pollOption.findMany({ where: { pollId }, orderBy: { position: "asc" } })
  ).map((option) => option.id);
  actAs(null);
  return { ...seed, pollId, token: shared.data.path.replace("/vote/", ""), cabin, hotel };
}

const poll = async (token: string) => {
  const result = await getSharedPoll(token);
  if (!result.success || !("poll" in result.data)) throw new Error("No poll shown");
  return result.data.poll;
};
/** Everything after this comes from another browser. */
const newBrowser = () => cookieJar.clear();

describe("a poll's link", () => {
  it("is for owners and editors to turn on, and stays the same", async () => {
    const { trip, pollId, token, viewer, outsider, owner } = await seedShared();
    actAs(viewer.id);
    expect(await sharePoll(pollId)).toMatchObject({ success: false });
    expect(await stopSharingPoll(pollId)).toMatchObject({ success: false });
    expect(await getPolls(trip.id)).toMatchObject({ data: [{ sharePath: null }] });
    actAs(outsider.id);
    expect(await sharePoll(pollId)).toEqual({ success: false, error: "Poll not found." });
    actAs(owner.id);
    expect(await sharePoll(pollId)).toEqual({ success: true, data: { path: `/vote/${token}` } });
    expect(await getPolls(trip.id)).toMatchObject({ data: [{ sharePath: `/vote/${token}` }] });
  });

  it("shows the poll and nothing about the trip or who voted", async () => {
    const { token, trip, viewer, cabin, pollId } = await seedShared();
    actAs(viewer.id);
    await setPollVotes(pollId, [cabin]);
    actAs(null);
    const shown = await poll(token);
    expect(shown).toMatchObject({
      question: "Where should we stay?",
      askedBy: "Eddie Editor",
      options: [
        { label: "Cabin", count: 1 },
        { label: "Hotel", count: 0 },
      ],
      mine: null,
    });
    const text = JSON.stringify(shown);
    for (const secret of [trip.id, trip.title, viewer.id, viewer.name!, viewer.email]) {
      expect(text).not.toContain(secret);
    }
  });

  it("sends members to the trip, and lets signed-in strangers vote as guests", async () => {
    const { token, trip, viewer, outsider } = await seedShared();
    actAs(viewer.id);
    expect(await getSharedPoll(token)).toEqual({ success: true, data: { tripId: trip.id } });
    actAs(outsider.id);
    expect((await poll(token)).question).toBe("Where should we stay?");
  });

  it("stops working when turned off, keeping votes, and a new one is different", async () => {
    const { token, pollId, cabin, editor, trip } = await seedShared();
    await setGuestVotes(token, "Gus", [cabin]);
    actAs(editor.id);
    await stopSharingPoll(pollId);
    expect(await getSharedPoll(token)).toMatchObject({ success: false });
    expect(await setGuestVotes(token, "Gus", [cabin])).toMatchObject({ success: false });
    expect(await getPolls(trip.id)).toMatchObject({
      data: [{ sharePath: null, guests: [{ name: "Gus" }] }],
    });
    expect(await sharePoll(pollId)).not.toMatchObject({ data: { path: `/vote/${token}` } });
    expect(await getSharedPoll("")).toMatchObject({ success: false });
    expect(await getSharedPoll("nope")).toMatchObject({ success: false });
  });
});

describe("guest votes", () => {
  it("can be cast, changed and removed from the same browser only", async () => {
    const { token, cabin, hotel, trip, editor } = await seedShared();
    expect(await setGuestVotes(token, "  Gus \n Guest ", [cabin])).toMatchObject({ success: true });
    expect((await poll(token)).mine).toEqual({ name: "Gus Guest", optionIds: [cabin] });
    await setGuestVotes(token, "Gus", [hotel]);
    expect(await prisma.pollGuest.count()).toBe(1);

    const key = [...cookieJar];
    newBrowser();
    expect((await poll(token)).mine).toBeNull();
    await setGuestVotes(token, "Gus", [cabin]);
    expect((await poll(token)).options.map((o) => o.count)).toEqual([1, 1]);
    expect(JSON.stringify(await prisma.pollGuest.findMany())).not.toContain(key[0][1]);

    cookieJar.clear();
    for (const [name, value] of key) cookieJar.set(name, value);
    await setGuestVotes(token, "", []);
    expect((await poll(token)).options.map((o) => o.count)).toEqual([1, 0]);
    expect(await prisma.pollGuest.count()).toBe(1);

    actAs(editor.id);
    expect(await getPolls(trip.id)).toMatchObject({
      data: [{ guests: [{ name: "Gus" }], options: [{ guestVotes: [{}] }, { guestVotes: [] }] }],
    });
  });

  it("follow the poll's rules", async () => {
    const { token, cabin, hotel, pollId, editor } = await seedShared();
    const other = await seedShared();
    expect(await setGuestVotes(token, "Gus", [cabin, hotel])).toMatchObject({ error: "Pick one option." });
    expect(await setGuestVotes(token, "Gus", [other.cabin])).toMatchObject({ success: false });
    expect(await setGuestVotes(token, " ", [cabin])).toMatchObject({ error: "Enter your name." });
    expect(await setGuestVotes(token, "g".repeat(41), [cabin])).toMatchObject({ success: false });
    actAs(editor.id);
    await closePoll(pollId);
    actAs(null);
    expect(await setGuestVotes(token, "Gus", [cabin])).toMatchObject({ error: "Voting has closed." });
    expect(await prisma.pollGuest.count()).toBe(0);
    expect((await poll(token)).open).toBe(false);
  });

  it("don't count as everyone having voted", async () => {
    const { token, cabin, pollId, owner, editor, viewer } = await seedShared({
      closing: { when: "allVoted" },
    });
    for (const name of ["Ann", "Bo", "Cy"]) {
      newBrowser();
      await setGuestVotes(token, name, [cabin]);
    }
    expect((await poll(token)).open).toBe(true);
    for (const user of [owner, editor, viewer]) {
      actAs(user.id);
      await setPollVotes(pollId, [cabin]);
    }
    actAs(null);
    expect((await poll(token)).open).toBe(false);
  });

  it("stop at a limit, though earlier guests can still change theirs", async () => {
    const { token, pollId, cabin, hotel } = await seedShared();
    await setGuestVotes(token, "First", [cabin]);
    await prisma.pollGuest.createMany({
      data: Array.from({ length: MAX_GUESTS_PER_POLL - 1 }, (_, i) => ({
        pollId,
        name: `Guest ${i}`,
        keyHash: `${i}`,
      })),
    });
    expect(await setGuestVotes(token, "First", [hotel])).toMatchObject({ success: true });
    newBrowser();
    expect(await setGuestVotes(token, "Late", [hotel])).toMatchObject({ success: false });
  });

  it("can be removed by editors, not viewers or through another poll", async () => {
    const { token, pollId, cabin, viewer, editor } = await seedShared();
    const other = await seedShared();
    await setGuestVotes(token, "Gus", [cabin]);
    const { id } = await prisma.pollGuest.findFirstOrThrow();
    actAs(viewer.id);
    expect(await removePollGuest(pollId, id)).toMatchObject({ success: false });
    actAs(other.editor.id);
    await removePollGuest(other.pollId, id);
    expect(await prisma.pollGuest.count()).toBe(1);
    actAs(editor.id);
    await removePollGuest(pollId, id);
    expect(await prisma.pollGuest.count()).toBe(0);
    expect(await prisma.pollGuestVote.count()).toBe(0);
  });

  it("are refused when the poll closes while they're being saved", async () => {
    const { token, pollId, cabin } = await seedShared();
    const commit = await holdOpen((tx) =>
      tx.tripPoll.update({ where: { id: pollId }, data: { closesAt: new Date() } }),
    );
    const vote = setGuestVotes(token, "Gus", [cabin]);
    await untilBlocked(1, vote);
    await commit();
    expect(await vote).toMatchObject({ error: "Voting has closed." });
  });
});
