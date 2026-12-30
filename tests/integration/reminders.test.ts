import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setTripEmails } from "@/actions/account";
import { setTripDates } from "@/actions/availability";
import { addComment, openComments } from "@/actions/comments";
import { updateTripDetails } from "@/actions/trip";
import { GET } from "@/app/api/cron/reminders/route";
import { POST } from "@/app/api/unsubscribe/route";
import { lockTrip, removeFromTrip } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { verifyUnsubscribe } from "@/lib/reminders/unsubscribe";

import { seedActivity, seedMember, seedPollTrip, seedTrip, seedTripWithRoles, seedUser } from "./factories";
import { actAs } from "./helpers";

vi.mock("@/auth", () => ({ signOut: vi.fn() }));

const DAY_MS = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY_MS).toISOString().slice(0, 10);

const fetchMock = vi.fn<typeof fetch>();
const emails = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

const run = async (secret = "cron") => {
  const response = await GET(
    new Request("http://localhost/api/cron/reminders", {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );
  return response.ok ? response.json() : response.status;
};

beforeEach(() => {
  const env = {
    EMAIL_REMINDERS: "everyone",
    RESEND_API_KEY: "key",
    EMAIL_FROM: "Roam <hi@roam.example>",
    APP_URL: "https://roam.example",
    AUTH_SECRET: "secret",
    CRON_SECRET: "cron",
  };
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  fetchMock.mockReset().mockImplementation(async () => Response.json({ id: "1" }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A trip starting in two days with one member besides the owner. */
async function seedUpcoming() {
  const [owner, friend] = [await seedUser(), await seedUser()];
  const trip = await seedTrip({ ownerId: owner.id, startDate: inDays(2) });
  await seedMember(trip.id, friend.id, "VIEWER");
  return { owner, friend, trip };
}

describe("the daily reminders run", () => {
  it("emails each member once, however often it runs", async () => {
    const { owner, friend, trip } = await seedUpcoming();

    const [first, second] = await Promise.all([run(), run()]);

    expect(first.sent + second.sent).toBe(2);
    expect(await run()).toEqual({ sent: 0, failed: 0, postponed: 0 });
    expect(emails().map((e) => e.to[0]).sort()).toEqual([owner.email, friend.email].sort());
    expect(emails()[0].text).toContain(`https://roam.example/trips/${trip.id}`);
  });

  it("mentions a comment to those who haven't read it, once", async () => {
    const [owner, friend] = [await seedUser(), await seedUser({ name: "Finn" })];
    const trip = await seedTrip({ ownerId: owner.id, startDate: inDays(30) });
    await seedMember(trip.id, friend.id, "VIEWER");
    const activity = await seedActivity(trip.days[0].id, "Tram 28 ride");
    actAs(friend.id);
    await addComment({ activityId: activity.id }, "Too crowded?");

    expect(await run()).toMatchObject({ sent: 1 });
    expect(emails()[0]).toMatchObject({
      to: [owner.email],
      subject: "Lisbon long weekend has a new comment",
      text: expect.stringContaining("Finn wrote about Tram 28 ride."),
    });
    expect(emails()[0].text).not.toContain("Too crowded?");

    await prisma.user.updateMany({ data: { lastTripEmailOn: null } });
    expect(await run()).toMatchObject({ sent: 0 });

    await addComment({ activityId: activity.id }, "Or go early");
    actAs(owner.id);
    await openComments({ activityId: activity.id });
    expect(await run()).toMatchObject({ sent: 0 });
  });

  it("does nothing for a wrong secret or while switched off", async () => {
    await seedUpcoming();
    expect(await run("guess")).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect(await run("")).toBe(401);
    vi.stubEnv("CRON_SECRET", "cron");
    vi.stubEnv("EMAIL_REMINDERS", "");
    expect(await run()).toEqual({ off: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("emails only the named address while trying it out", async () => {
    const { friend } = await seedUpcoming();
    vi.stubEnv("EMAIL_REMINDERS", friend.email.toUpperCase());
    expect(await run()).toMatchObject({ sent: 1 });
    expect(emails()[0].to).toEqual([friend.email]);
  });

  it("skips people who turned emails off, archived the trip, or deleted their account", async () => {
    const { owner, friend, trip } = await seedUpcoming();
    const gone = await seedUser();
    await seedMember(trip.id, gone.id, "VIEWER");
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    await prisma.tripMember.updateMany({ where: { userId: friend.id }, data: { archivedAt: new Date() } });
    actAs(owner.id);
    expect(await setTripEmails(false)).toMatchObject({ success: true });

    expect(await run()).toMatchObject({ sent: 0 });

    expect(await setTripEmails(true)).toMatchObject({ success: true });
    expect(await run()).toMatchObject({ sent: 1 });
  });

  it("leaves out trips someone was taken off or archived during the run", async () => {
    const { friend, trip: removed } = await seedUpcoming();
    const { trip: kept } = await seedUpcoming();
    const { trip: archived } = await seedUpcoming();
    await seedMember(kept.id, friend.id, "VIEWER");
    await seedMember(archived.id, friend.id, "VIEWER");
    vi.stubEnv("EMAIL_REMINDERS", friend.email);

    // The queue is read first; the changes land before anyone is claimed.
    const findMany = prisma.user.findMany.bind(prisma.user);
    vi.spyOn(prisma.user, "findMany").mockImplementationOnce((async (args: never) => {
      const queue = await findMany(args);
      await prisma.$transaction(async (tx) => {
        await lockTrip(tx, removed.id);
        await removeFromTrip(tx, removed.id, friend.id);
      });
      await prisma.tripMember.update({
        where: { userId_tripId: { userId: friend.id, tripId: archived.id } },
        data: { archivedAt: new Date() },
      });
      return queue;
    }) as never);

    expect(await run()).toMatchObject({ sent: 1 });
    expect(emails()[0].text).toContain(kept.id);
    expect(emails()[0].text).not.toContain(removed.id);
    expect(emails()[0].text).not.toContain(archived.id);
    const recorded = await prisma.tripEmailItem.findMany({ select: { userId: true, tripId: true } });
    expect(recorded).toEqual([{ userId: friend.id, tripId: kept.id }]);
  });

  it("tries again after a refusal, but not when the outcome is unknown", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { friend } = await seedUpcoming();
    vi.stubEnv("EMAIL_REMINDERS", friend.email);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 422 }));
    expect(await run()).toMatchObject({ sent: 0, failed: 1 });
    expect(await prisma.tripEmailItem.count()).toBe(0);

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await run()).toMatchObject({ sent: 0, failed: 1 });
    expect(await run()).toMatchObject({ sent: 0, failed: 0 });
  });

  it("stops at Resend's limit and leaves the rest for tomorrow", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedUpcoming();
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    expect(await run()).toEqual({ sent: 0, failed: 1, postponed: 1 });
    expect(await prisma.user.count({ where: { lastTripEmailOn: null } })).toBe(2);
  });

  it("asks poll members who haven't marked any days", async () => {
    const [owner, friend] = [await seedUser(), await seedUser()];
    const trip = await seedPollTrip({ ownerId: owner.id });
    await seedMember(trip.id, friend.id, "VIEWER");
    await prisma.tripMember.updateMany({ data: { createdAt: new Date(Date.now() - 3 * DAY_MS) } });
    for (const user of [owner, friend]) {
      await prisma.tripPreference.create({ data: { userId: user.id, tripId: trip.id } });
    }
    await prisma.availabilityDay.create({
      data: { tripId: trip.id, userId: owner.id, date: new Date("2030-07-02") },
    });

    await run();

    expect(emails().map((e) => [e.to[0], e.subject])).toEqual([
      [friend.email, "When are you free for Somewhere sunny?"],
    ]);
  });
});

describe("polls", () => {
  it("asks those who haven't voted, then tells everyone the result", async () => {
    const { trip, owner, editor, viewer } = await seedTripWithRoles();
    await prisma.tripMember.updateMany({ data: { createdAt: new Date(Date.now() - DAY_MS) } });
    for (const user of [owner, editor, viewer]) {
      await prisma.tripPreference.create({ data: { userId: user.id, tripId: trip.id } });
    }
    const poll = await prisma.tripPoll.create({
      data: {
        tripId: trip.id,
        question: "Where should we stay?",
        closesAt: new Date(Date.now() + DAY_MS),
        options: {
          create: [
            { label: "Cabin", position: 0, votes: { create: [{ userId: owner.id }, { userId: editor.id }] } },
            { label: "Hotel", position: 1 },
          ],
        },
      },
    });

    await run();
    expect(emails().map((e) => e.to[0])).toEqual([viewer.email]);
    expect(emails()[0].subject).toContain("needs your vote: Where should we stay?");

    fetchMock.mockClear();
    await prisma.user.updateMany({ data: { lastTripEmailOn: null } });
    await prisma.tripPoll.update({ where: { id: poll.id }, data: { closesAt: new Date() } });
    await run();
    expect(emails()).toHaveLength(3);
    expect(emails()[0].text).toContain("The winner is Cabin.");
  });
});

describe("news about a trip", () => {
  it("covers dates and a destination that were open, not later corrections", async () => {
    const [owner, friend] = [await seedUser(), await seedUser()];
    const trip = await seedPollTrip({ ownerId: owner.id });
    await seedMember(trip.id, friend.id, "VIEWER");
    actAs(owner.id);

    await setTripDates(trip.id, "2030-07-03", "2030-07-06");
    await updateTripDetails(trip.id, { title: "Sun", destination: "Porto" });
    const { datesSetAt, destinationSetAt } = await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } });
    expect(datesSetAt).not.toBeNull();
    expect(destinationSetAt).not.toBeNull();

    await updateTripDetails(trip.id, { title: "Sun", destination: "Porto, Portugal" });
    const after = await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } });
    expect(after.destinationSetAt).toEqual(destinationSetAt);

    await run();
    expect(emails()).toHaveLength(2);
    expect(emails()[0].subject).toBe("News about Sun");
    expect(emails()[0].text).toContain("Sun is going to Porto, Portugal");
  });

  it("stays silent about a trip created with both", async () => {
    await seedTripWithRoles();
    expect(await run()).toMatchObject({ sent: 0 });
  });
});

describe("unsubscribing from an email", () => {
  it("works from the mail app's button, for that person only", async () => {
    const { owner, friend } = await seedUpcoming();
    await run();
    const mail = emails().find((e) => e.to[0] === friend.email);
    const url = mail.headers["List-Unsubscribe"].slice(1, -1);

    expect((await POST(new Request(url, { method: "POST" }))).status).toBe(200);
    const off = await prisma.user.findMany({ where: { tripEmailsOffAt: { not: null } } });
    expect(off.map((u) => u.id)).toEqual([friend.id]);

    const forged = new URL(url);
    forged.searchParams.set("user", owner.id);
    expect((await POST(new Request(forged, { method: "POST" }))).status).toBe(400);
    expect(verifyUnsubscribe(friend.id, undefined)).toBeNull();
  });
});
