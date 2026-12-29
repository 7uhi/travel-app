import { describe, expect, it } from "vitest";

import { leaveTrip, removeMember } from "@/actions/members";
import { closePoll, createPoll, deletePoll, getPolls, setPollClosing, setPollVotes } from "@/actions/polls";
import { prisma } from "@/lib/prisma";
import type { PollInput } from "@/types";

import { seedTripWithRoles } from "./factories";
import { actAs, actInTurn, holdOpen, untilBlocked } from "./helpers";

const HOUR = 3_600_000;
const inHours = (n: number) => new Date(Date.now() + n * HOUR).toISOString();

const by = (hours: number) => ({ when: "deadline" as const, closesAt: inHours(hours) });

const input = (data: Partial<PollInput> = {}): PollInput => ({
  question: "Where should we stay?",
  options: ["Cabin", "Hotel", "Tent"],
  multiple: false,
  closing: by(48),
  ...data,
});

/** A trip with a poll its editor started. */
async function seedPoll(data: Partial<PollInput> = {}) {
  const seed = await seedTripWithRoles();
  actAs(seed.editor.id);
  const created = await createPoll(seed.trip.id, input(data));
  if (!created.success) throw new Error(created.error);
  const options = await prisma.pollOption.findMany({
    where: { pollId: created.data.id },
    orderBy: { position: "asc" },
  });
  return { ...seed, pollId: created.data.id, options: options.map((o) => o.id) };
}

const picks = async (userId: string) =>
  (await prisma.pollVote.findMany({ where: { userId }, select: { option: { select: { label: true } } } }))
    .map((vote) => vote.option.label)
    .sort();

describe("starting a poll", () => {
  it("is for owners and editors, and every member sees it", async () => {
    const { trip, editor, viewer, outsider } = await seedPoll();
    actAs(viewer.id);
    expect(await createPoll(trip.id, input())).toMatchObject({ success: false });
    expect(await getPolls(trip.id)).toMatchObject({
      success: true,
      data: [
        {
          question: "Where should we stay?",
          open: true,
          createdBy: { id: editor.id },
          options: [{ label: "Cabin" }, { label: "Hotel" }, { label: "Tent" }],
        },
      ],
    });
    actAs(outsider.id);
    expect(await createPoll(trip.id, input())).toEqual({ success: false, error: "Trip not found." });
    expect(await getPolls(trip.id)).toEqual({ success: false, error: "Trip not found." });
  });

  it("checks the question, options, and deadline", async () => {
    const { trip, owner } = await seedTripWithRoles();
    actAs(owner.id);
    const errorOf = async (data: Partial<PollInput>) => {
      const result = await createPoll(trip.id, input(data));
      return result.success ? null : result.error;
    };
    expect(await errorOf({ question: "  " })).toBe("Type a question first.");
    expect(await errorOf({ options: ["Cabin", " "] })).toBe("Add at least two options.");
    expect(await errorOf({ options: ["Cabin", "cabin "] })).toBe("Each option must be different.");
    expect(await errorOf({ options: Array.from({ length: 11 }, (_, i) => `${i}`) })).toContain("up to 10");
    expect(await errorOf({ closing: by(-1) })).toBe("The deadline must be in the future.");
    expect(await errorOf({ closing: { when: "deadline", closesAt: "tomorrow" } })).toContain("valid day");
    expect(await errorOf({ closing: by(24 * 400) })).toContain("within a year");
    expect(await prisma.tripPoll.count()).toBe(0);
    expect(await errorOf({ closing: { when: "manual" }, options: ["Cabin", "Hotel", ""] })).toBeNull();
  });
});

describe("voting", () => {
  it("lets a viewer pick, switch, and take back one option", async () => {
    const { viewer, pollId, options } = await seedPoll();
    actAs(viewer.id);
    expect(await setPollVotes(pollId, [options[0]])).toMatchObject({ success: true });
    await setPollVotes(pollId, [options[1]]);
    expect(await picks(viewer.id)).toEqual(["Hotel"]);
    expect(await setPollVotes(pollId, options.slice(0, 2))).toEqual({ success: false, error: "Pick one option." });
    expect(await picks(viewer.id)).toEqual(["Hotel"]);
    await setPollVotes(pollId, []);
    expect(await picks(viewer.id)).toEqual([]);
  });

  it("allows several options when the poll does", async () => {
    const { viewer, owner, pollId, options } = await seedPoll({ multiple: true });
    actAs(owner.id);
    await setPollVotes(pollId, [options[2]]);
    actAs(viewer.id);
    await setPollVotes(pollId, options.slice(0, 2));
    expect(await picks(viewer.id)).toEqual(["Cabin", "Hotel"]);
    expect(await picks(owner.id)).toEqual(["Tent"]);
  });

  it("refuses outsiders and options from another poll", async () => {
    const { viewer, outsider, pollId, options } = await seedPoll();
    const other = await seedPoll();
    actAs(viewer.id);
    expect(await setPollVotes(pollId, [other.options[0]])).toMatchObject({ success: false });
    actAs(outsider.id);
    expect(await setPollVotes(pollId, [options[0]])).toEqual({ success: false, error: "Poll not found." });
    expect(await prisma.pollVote.count()).toBe(0);
  });

  it("keeps one vote when the same person votes twice at once", async () => {
    const { viewer, pollId, options } = await seedPoll();
    actInTurn(viewer.id, viewer.id);
    await Promise.all([setPollVotes(pollId, [options[0]]), setPollVotes(pollId, [options[1]])]);
    expect(await picks(viewer.id)).toHaveLength(1);
  });
});

describe("the deadline", () => {
  it("ends voting, and a later one opens it again", async () => {
    const { trip, viewer, editor, pollId, options } = await seedPoll();
    await prisma.tripPoll.update({ where: { id: pollId }, data: { closesAt: new Date(Date.now() - 1000) } });
    actAs(viewer.id);
    expect(await setPollVotes(pollId, [options[0]])).toEqual({ success: false, error: "Voting has closed." });
    expect(await getPolls(trip.id)).toMatchObject({ data: [{ open: false }] });
    expect(await setPollClosing(pollId, by(5))).toMatchObject({ success: false });

    actAs(editor.id);
    expect(await setPollClosing(pollId, by(5))).toMatchObject({ success: true });
    actAs(viewer.id);
    expect(await setPollVotes(pollId, [options[0]])).toMatchObject({ success: true });
  });

  it("stops a vote that was waiting while someone closed the poll", async () => {
    const { viewer, pollId, options } = await seedPoll();
    actAs(viewer.id);
    const commit = await holdOpen((tx) =>
      tx.tripPoll.update({ where: { id: pollId }, data: { closesAt: new Date() } }),
    );
    const vote = setPollVotes(pollId, [options[0]]);
    await untilBlocked(1, vote);
    await commit();
    expect(await vote).toEqual({ success: false, error: "Voting has closed." });
  });

  it("is kept when an already closed poll is closed again", async () => {
    const { editor, viewer, pollId } = await seedPoll({ closing: { when: "manual" } });
    const closesAt = async () =>
      (await prisma.tripPoll.findUniqueOrThrow({ where: { id: pollId } })).closesAt;
    actAs(viewer.id);
    expect(await closePoll(pollId)).toMatchObject({ success: false });
    actAs(editor.id);
    await closePoll(pollId);
    const first = await closesAt();
    expect(first).not.toBeNull();
    await closePoll(pollId);
    expect(await closesAt()).toEqual(first);
  });
});

it("deleting is for editors, and takes the votes along", async () => {
  const { viewer, editor, pollId, options } = await seedPoll();
  actAs(viewer.id);
  await setPollVotes(pollId, [options[0]]);
  expect(await deletePoll(pollId)).toMatchObject({ success: false });
  actAs(editor.id);
  expect(await deletePoll(pollId)).toMatchObject({ success: true });
  expect(await prisma.pollVote.count()).toBe(0);
  expect(await deletePoll(pollId)).toEqual({ success: false, error: "Poll not found." });
});

it("leaving a trip takes the person's votes, but not the polls they started", async () => {
  const { trip, editor, pollId, options } = await seedPoll();
  await setPollVotes(pollId, [options[0]]);
  actAs(editor.id);
  await leaveTrip(trip.id).catch(() => {});
  expect(await prisma.tripMember.count({ where: { userId: editor.id } })).toBe(0);
  expect(await prisma.pollVote.count()).toBe(0);
  expect(await prisma.tripPoll.count()).toBe(1);
});

describe("closing once everyone has voted", () => {
  const seedAllVoted = () => seedPoll({ closing: { when: "allVoted" } });
  const isOpen = async (pollId: string) =>
    (await prisma.tripPoll.findUniqueOrThrow({ where: { id: pollId } })).closesAt === null;

  it("lets people change their vote until the last person votes", async () => {
    const { owner, editor, viewer, pollId, options } = await seedAllVoted();
    for (const [user, option] of [[owner, 0], [editor, 0], [owner, 1]] as const) {
      actAs(user.id);
      expect(await setPollVotes(pollId, [options[option]])).toMatchObject({ success: true });
      expect(await isOpen(pollId)).toBe(true);
    }
    expect(await picks(owner.id)).toEqual(["Hotel"]);

    actAs(viewer.id);
    await setPollVotes(pollId, [options[1]]);
    expect(await isOpen(pollId)).toBe(false);
    expect(await setPollVotes(pollId, [options[0]])).toEqual({ success: false, error: "Voting has closed." });
  });

  it("closes when the last two people vote at the same moment", async () => {
    const { owner, editor, viewer, pollId, options } = await seedAllVoted();
    actAs(owner.id);
    await setPollVotes(pollId, [options[0]]);
    actInTurn(editor.id, viewer.id);
    await Promise.all([setPollVotes(pollId, [options[0]]), setPollVotes(pollId, [options[1]])]);
    expect(await isOpen(pollId)).toBe(false);
  });

  it("closes when the only person who hadn't voted is removed", async () => {
    const { trip, owner, editor, viewer, pollId, options } = await seedAllVoted();
    for (const user of [owner, editor]) {
      actAs(user.id);
      await setPollVotes(pollId, [options[0]]);
    }
    expect(await isOpen(pollId)).toBe(true);
    actAs(owner.id);
    expect(await removeMember(trip.id, viewer.id)).toMatchObject({ success: true });
    expect(await isOpen(pollId)).toBe(false);
  });

  it("leaves other polls open, and can't be chosen once everyone has voted", async () => {
    const { owner, editor, viewer, pollId, options } = await seedPoll();
    for (const user of [owner, editor, viewer]) {
      actAs(user.id);
      await setPollVotes(pollId, [options[0]]);
    }
    actAs(editor.id);
    expect(await setPollClosing(pollId, { when: "allVoted" })).toMatchObject({
      success: false,
      error: expect.stringContaining("Everyone has voted already"),
    });
    expect(await setPollClosing(pollId, { when: "manual" })).toMatchObject({ success: true });
    expect(await isOpen(pollId)).toBe(true);
  });
});
