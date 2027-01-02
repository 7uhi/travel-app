import { createPublicKey, verify } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteMyAccount } from "@/actions/account";
import { setTripDates } from "@/actions/availability";
import { addComment } from "@/actions/comments";
import { addPushDevice, removePushDevice } from "@/actions/notifications";
import { closePoll, createPoll, setPollVotes } from "@/actions/polls";
import { updateTripDetails } from "@/actions/trip";
import { GET } from "@/app/api/cron/reminders/route";
import { lockTrip, removeFromTrip } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { pushPublicKey } from "@/lib/push/send";

import { fakeDevice } from "../push-device";
import { seedActivity, seedMember, seedPollTrip, seedTrip, seedUser } from "./factories";
import { actAs, settleAfter } from "./helpers";

vi.mock("@/auth", () => ({ signOut: vi.fn() }));

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "secret");
  vi.stubEnv("APP_URL", "https://roam.example");
  vi.stubEnv("CRON_SECRET", "cron");
  vi.stubEnv("EMAIL_REMINDERS", "");
  fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  await settleAfter();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const runDaily = () =>
  GET(
    new Request("http://localhost/api/cron/reminders", {
      headers: { authorization: "Bearer cron" },
    }),
  );

type Device = ReturnType<typeof fakeDevice>;

/** A device with notifications on, and what it gets from now on. */
async function signUp(userId: string, device: Device = fakeDevice()) {
  actAs(userId);
  expect(await addPushDevice(device.subscription)).toMatchObject({ success: true });
  const before = fetchMock.mock.calls.length;
  const got = async () => {
    await settleAfter();
    return fetchMock.mock.calls
      .slice(before)
      .filter(([url]) => url === device.subscription.endpoint)
      .map(([, init]) => device.read(init!.body as Uint8Array));
  };
  return { device, got };
}

async function seedGroup() {
  const [owner, friend] = [await seedUser({ name: "Olive" }), await seedUser({ name: "Finn" })];
  const trip = await seedTrip({ ownerId: owner.id, startDate: inDays(30) });
  await seedMember(trip.id, friend.id, "VIEWER");
  return { owner, friend, trip };
}

const ask = (tripId: string, when: "allVoted" | "manual" = "manual") =>
  createPoll(tripId, {
    question: "Where do we stay?",
    multiple: false,
    options: ["Hotel", "Flat"],
    closing: { when } as never,
  });

describe("turning notifications on", () => {
  it("greets a new device once, with a message only Roam can send", async () => {
    const user = await seedUser();
    const device = fakeDevice();
    actAs(user.id);
    expect(await addPushDevice(device.subscription)).toMatchObject({ data: { added: true } });
    expect(await addPushDevice(device.subscription)).toMatchObject({ data: { added: false } });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(device.subscription.endpoint);
    expect(device.read(init!.body as Uint8Array)).toMatchObject({ title: "Notifications are on" });

    const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(
      new Headers(init!.headers).get("authorization")!,
    )!;
    expect(key).toBe(pushPublicKey());
    const [head, claims, signature] = token.split(".");
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
      aud: "https://fcm.googleapis.com",
      sub: "https://roam.example",
    });
    const point = Buffer.from(key, "base64url");
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${head}.${claims}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      ),
    ).toBe(true);
  });

  it("refuses strangers, other addresses, and devices it can't reach", async () => {
    const { subscription } = fakeDevice();
    expect(await addPushDevice(subscription)).toMatchObject({ success: false });
    actAs((await seedUser()).id);
    expect(await addPushDevice({ endpoint: "x" })).toMatchObject({ success: false });
    expect(
      await addPushDevice({ ...subscription, endpoint: "https://10.0.0.1/admin" }),
    ).toMatchObject({ success: false });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    expect(await addPushDevice(subscription)).toMatchObject({ success: false });
    expect(await prisma.pushDevice.count()).toBe(0);
  });

  it("moves with the browser to whoever signs in there, and only they can turn it off", async () => {
    const { owner, friend, trip } = await seedGroup();
    const { device } = await signUp(owner.id);
    const { got } = await signUp(friend.id, device);
    expect(await prisma.pushDevice.findMany()).toMatchObject([{ userId: friend.id }]);

    actAs(owner.id);
    await removePushDevice(device.subscription.endpoint);
    await ask(trip.id);
    expect(await got()).toHaveLength(1);

    actAs(friend.id);
    await removePushDevice(device.subscription.endpoint);
    expect(await prisma.pushDevice.count()).toBe(0);
  });

  it("ends with the account", async () => {
    const user = await seedUser();
    await signUp(user.id);
    await deleteMyAccount("DELETE").catch(() => {});
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject({
      deletedAt: expect.any(Date),
    });
    expect(await prisma.pushDevice.count()).toBe(0);
  });
});

describe("news", () => {
  it("reaches everyone else's devices right away, and nobody twice", async () => {
    const { owner, friend, trip } = await seedGroup();
    const mine = await signUp(owner.id);
    const phone = await signUp(friend.id);
    const laptop = await signUp(friend.id);

    actAs(owner.id);
    await ask(trip.id);

    const message = {
      title: "Lisbon long weekend has a new poll",
      body: "Where do we stay?",
      path: `/trips/${trip.id}/ideas`,
    };
    expect(await phone.got()).toMatchObject([message]);
    expect(await laptop.got()).toMatchObject([message]);
    await runDaily();
    expect(await phone.got()).toHaveLength(1);
    expect(await mine.got()).toEqual([]);
  });

  it("tells of comments without what they say", async () => {
    const { owner, friend, trip } = await seedGroup();
    const { got } = await signUp(owner.id);
    const activity = await seedActivity(trip.days[0].id, "Tram 28 ride");
    actAs(friend.id);
    await addComment({ activityId: activity.id }, "Too crowded?");
    await settleAfter();
    await addComment({ activityId: activity.id }, "Or go early");

    const messages = await got();
    expect(messages).toMatchObject([
      { title: "Lisbon long weekend has a new comment", body: "Finn wrote about Tram 28 ride." },
      { title: "Lisbon long weekend has a new comment" },
    ]);
    expect(messages[1].tag).toBe(messages[0].tag);
    expect(JSON.stringify(messages)).not.toContain("crowded");
  });

  it("tells how a poll ended, when it's closed or the last vote is in", async () => {
    const { owner, friend, trip } = await seedGroup();
    const { got } = await signUp(friend.id);
    actAs(owner.id);
    const first = await ask(trip.id);
    const second = await ask(trip.id, "allVoted");
    if (!first.success || !second.success) throw new Error("No polls");
    const vote = async (pollId: string) => {
      const options = await prisma.pollOption.findMany({ where: { pollId }, orderBy: { position: "asc" } });
      await setPollVotes(pollId, [options[0].id]);
      await settleAfter();
    };
    await vote(first.data.id);
    await closePoll(first.data.id);
    await settleAfter();
    await vote(second.data.id);
    actAs(friend.id);
    await vote(second.data.id);
    const results = (await got()).filter(({ title }) => title.includes("voted"));
    // The second ended with their own vote, which they saw.
    expect(results).toMatchObject([{ body: "The winner is Hotel." }]);
    expect(await prisma.tripPoll.count({ where: { closesAt: null } })).toBe(0);
  });

  it("tells of dates and a destination that were still open", async () => {
    const [owner, friend] = [await seedUser(), await seedUser()];
    const trip = await seedPollTrip({ ownerId: owner.id });
    await prisma.trip.update({ where: { id: trip.id }, data: { destination: null } });
    await seedMember(trip.id, friend.id, "EDITOR");
    const { got } = await signUp(friend.id);
    actAs(owner.id);
    await setTripDates(trip.id, inDays(30), inDays(32));
    await settleAfter();
    await updateTripDetails(trip.id, { title: "Away", destination: "Porto" });
    await settleAfter();
    await updateTripDetails(trip.id, { title: "Away", destination: "Faro" });
    expect((await got()).map(({ title }) => title)).toEqual([
      expect.stringContaining("has dates"),
      "Away is going to Porto",
    ]);
  });

  it("forgets a device that's gone", async () => {
    const { owner, friend, trip } = await seedGroup();
    await signUp(friend.id);
    fetchMock.mockResolvedValue(new Response(null, { status: 410 }));
    actAs(owner.id);
    await ask(trip.id);
    await settleAfter();
    expect(await prisma.pushDevice.count()).toBe(0);
  });

  it("skips people who were taken off or archived the trip", async () => {
    const { owner, friend, trip } = await seedGroup();
    const other = await seedUser();
    await seedMember(trip.id, other.id, "VIEWER");
    const devices = [await signUp(friend.id), await signUp(other.id)];
    await prisma.tripMember.updateMany({ where: { userId: other.id }, data: { archivedAt: new Date() } });

    // Found as a member; taken off before they're told.
    const findMany = prisma.user.findMany.bind(prisma.user);
    vi.spyOn(prisma.user, "findMany").mockImplementationOnce((async (args: never) => {
      const found = await findMany(args);
      await prisma.$transaction(async (tx) => {
        await lockTrip(tx, trip.id);
        await removeFromTrip(tx, trip.id, friend.id);
      });
      return found;
    }) as never);
    actAs(owner.id);
    await ask(trip.id);
    for (const { got } of devices) expect(await got()).toEqual([]);
  });
});

describe("the daily run", () => {
  it("reminds people once, also while trip emails are off", async () => {
    const [owner, friend] = [await seedUser(), await seedUser()];
    const trip = await seedTrip({ ownerId: owner.id, startDate: inDays(2) });
    await seedMember(trip.id, friend.id, "VIEWER");
    const { got } = await signUp(friend.id);

    await Promise.all([runDaily(), runDaily()]);
    await runDaily();
    expect(await got()).toMatchObject([
      { title: expect.stringContaining("Lisbon long weekend starts"), path: `/trips/${trip.id}` },
    ]);
  });

  it("leaves out what happened before notifications were on", async () => {
    const { owner, friend, trip } = await seedGroup();
    actAs(owner.id);
    await ask(trip.id);
    const { got } = await signUp(friend.id);
    await runDaily();
    expect(await got()).toEqual([]);
  });
});
