import { after } from "next/server";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { pushPublicKey, sendPush } from "@/lib/push/send";
import { findPeopleWithNews, stillTheirs, type PersonWithNews } from "@/lib/reminders/people";
import type { NewsItem } from "@/lib/reminders/plan";
import { reportError } from "@/lib/report-error";

/*
 * The same news and reminders as the trip emails, as notifications: news right
 * after it happens, reminders once a day.
 */

const DAY_MS = 86_400_000;
/** The emails come after these in the daily run, and need most of its time. */
const RUN_BUDGET_MS = 20_000;
const PEOPLE_AT_ONCE = 10;

const mayNotify = { pushDevices: { some: {} } } satisfies Prisma.UserWhereInput;

/** Trips ahead or under way. Days are UTC, so the last evening gets a day more. */
function current(now: Date): Prisma.TripWhereInput {
  const today = new Date(now.toISOString().slice(0, 10));
  return {
    OR: [
      { startDate: { gt: today } },
      { endDate: { gte: new Date(today.getTime() - DAY_MS) } },
      { startDate: null, windowEnd: { gte: today } },
    ],
  };
}

/** Once the response is out, notifies the trip's other members of what just changed. */
export function notifyGroup(tripId: string, actorId: string): void {
  if (!pushPublicKey()) return;
  after(async () => {
    try {
      const now = new Date();
      const people = await findPeopleWithNews(
        "PUSH",
        mayNotify,
        { AND: [{ id: tripId }, current(now)] },
        now,
      );
      await Promise.all(
        people.map((person) =>
          notify(
            { ...person, items: person.items.filter((item) => item.kind === "news") },
            // Whoever did it knows, so for them it's only marked as told.
            { silently: person.id === actorId },
          ),
        ),
      );
    } catch (error) {
      reportError("notifyGroup", error);
    }
  });
}

export interface PushRunResult {
  notified: number;
  /** People left for tomorrow because time ran out. */
  postponed: number;
}

/** The daily run: reminders, and news that came about by itself, such as a poll's deadline. */
export async function sendPushReminders(now = new Date()): Promise<PushRunResult> {
  if (!pushPublicKey()) return { notified: 0, postponed: 0 };
  const queue = await findPeopleWithNews("PUSH", mayNotify, current(now), now);
  const startedAt = Date.now();
  let notified = 0;
  for (let next = 0; next < queue.length; next += PEOPLE_AT_ONCE) {
    if (Date.now() - startedAt > RUN_BUDGET_MS) {
      return { notified, postponed: queue.length - next };
    }
    const told = await Promise.all(
      queue.slice(next, next + PEOPLE_AT_ONCE).map((person) => notify(person)),
    );
    notified += told.filter(Boolean).length;
  }
  return { notified, postponed: 0 };
}

/**
 * Records what someone is told and sends it to each of their devices. Whether
 * anything was sent. What can't be delivered isn't tried again: missing one is
 * better than getting it twice, or late.
 */
async function notify(
  { id: userId, items }: PersonWithNews,
  { silently = false } = {},
): Promise<boolean> {
  if (items.length === 0) return false;
  try {
    const fresh = await claim(userId, items);
    if (silently || fresh.length === 0) return false;

    const devices = await prisma.pushDevice.findMany({ where: { userId } });
    const gone = new Set<string>();
    let sent = false;
    await Promise.all(
      devices.flatMap((device) =>
        fresh.map(async (item) => {
          const outcome = await sendPush(
            device,
            {
              title: item.headline,
              body: item.body,
              path: item.path,
              // One notification per trip about comments; the rest stand alone.
              tag: `${item.tripId}:${item.key.startsWith("comments:") ? "comments" : item.key}`,
            },
            { urgent: item.kind === "news" },
          );
          if (outcome === "sent") sent = true;
          if (outcome === "gone") gone.add(device.id);
        }),
      ),
    );
    if (gone.size > 0) {
      await prisma.pushDevice.deleteMany({ where: { id: { in: [...gone] } } });
    }
    return sent;
  } catch (error) {
    // Such as a trip deleted since it was read.
    reportError("notify", error);
    return false;
  }
}

/** The items nobody told them yet, now marked as told. */
async function claim(userId: string, items: NewsItem[]): Promise<NewsItem[]> {
  return prisma.$transaction(async (tx) => {
    const theirs = await stillTheirs(tx, userId, items);
    const added = await tx.tripEmailItem.createManyAndReturn({
      data: theirs.map(({ tripId, key }) => ({ userId, tripId, key, channel: "PUSH" as const })),
      // Told by another run that got there first.
      skipDuplicates: true,
      select: { tripId: true, key: true },
    });
    return theirs.filter(({ tripId, key }) =>
      added.some((row) => row.tripId === tripId && row.key === key),
    );
  });
}
