import type { Prisma } from "@/generated/prisma/client";
import { unreadComments } from "@/lib/comments";
import { sendEmail, type EmailContent } from "@/lib/email";
import { leadingOptions } from "@/lib/polls";
import { prisma } from "@/lib/prisma";
import type { ReminderConfig } from "@/lib/reminders/config";
import { renderEmail } from "@/lib/reminders/email";
import { NEWS_DAYS, planTrip, urgency, type EmailItem } from "@/lib/reminders/plan";
import { unsubscribeQuery } from "@/lib/reminders/unsubscribe";
import { reportError } from "@/lib/report-error";

/** Resend's free plan sends 100 a day; sign-in codes get the other half. */
const MAX_EMAILS_PER_RUN = 50;
/** Stop starting new sends well before the function's own limit. */
const RUN_BUDGET_MS = 90_000;
/** Resend accepts 10 requests a second. */
const PAUSE_MS = 150;

export interface RunResult {
  sent: number;
  failed: number;
  /** Left for tomorrow because a limit was reached. */
  postponed: number;
}

/**
 * The daily run: works out who has something to hear and sends each of them
 * one email. Safe to run twice, since each person is claimed for the day
 * before their email goes out.
 */
export async function sendReminders(
  config: ReminderConfig,
  now = new Date(),
): Promise<RunResult> {
  const today = new Date(now.toISOString().slice(0, 10));
  const queue = await findRecipients(config, now, today);
  const result: RunResult = { sent: 0, failed: 0, postponed: 0 };
  const startedAt = Date.now();

  for (const [index, planned] of queue.entries()) {
    if (index >= MAX_EMAILS_PER_RUN || Date.now() - startedAt > RUN_BUDGET_MS) {
      result.postponed = queue.length - index;
      break;
    }
    const recipient = await claim(planned, today);
    if (!recipient) continue;

    const query = unsubscribeQuery(recipient.id, config.secret);
    const content = renderEmail({
      name: recipient.name,
      items: recipient.items,
      appUrl: config.appUrl,
      unsubscribeUrl: `${config.appUrl}/unsubscribe?${query}`,
    });
    const outcome = await deliver(config, recipient, content, query, today);
    if (outcome === "sent") {
      result.sent += 1;
    } else {
      result.failed += 1;
      if (outcome !== "unknown") await release(recipient);
      // Out of quota or sending too fast: the others would fail the same way.
      if (outcome === "limited") {
        result.postponed = queue.length - index - 1;
        break;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  return result;
}

interface Recipient {
  id: string;
  email: string;
  name: string | null;
  lastTripEmailOn: Date | null;
  items: EmailItem[];
}

const mayEmail = (today: Date) =>
  ({
    deletedAt: null,
    tripEmailsOffAt: null,
    OR: [{ lastTripEmailOn: null }, { lastTripEmailOn: { lt: today } }],
  }) satisfies Prisma.UserWhereInput;

async function findRecipients(
  config: ReminderConfig,
  now: Date,
  today: Date,
): Promise<Recipient[]> {
  // Trips still ahead that the person hasn't archived.
  const ahead = {
    archivedAt: null,
    trip: {
      OR: [
        { startDate: { gt: today } },
        { startDate: null, windowEnd: { gte: today } },
      ],
    },
  } satisfies Prisma.TripMemberWhereInput;

  const recent = {
    createdAt: { gt: new Date(now.getTime() - NEWS_DAYS * 86_400_000) },
  } satisfies Prisma.CommentWhereInput;

  const users = await prisma.user.findMany({
    where: {
      ...mayEmail(today),
      ...(config.onlyTo && {
        email: { equals: config.onlyTo, mode: "insensitive" as const },
      }),
      memberships: { some: ahead },
    },
    select: {
      id: true,
      email: true,
      name: true,
      lastTripEmailOn: true,
      memberships: {
        where: ahead,
        select: {
          createdAt: true,
          trip: {
            select: {
              id: true,
              title: true,
              destination: true,
              startDate: true,
              endDate: true,
              datesSetAt: true,
              destinationSetAt: true,
              _count: { select: { members: true } },
              conversations: {
                where: { comments: { some: recent } },
                select: {
                  id: true,
                  activities: { select: { title: true }, take: 1 },
                  ideas: { select: { title: true }, take: 1 },
                  comments: {
                    where: recent,
                    select: {
                      authorId: true,
                      createdAt: true,
                      author: { select: { name: true } },
                    },
                  },
                },
              },
              polls: {
                orderBy: { createdAt: "asc" },
                select: {
                  id: true,
                  question: true,
                  createdAt: true,
                  closesAt: true,
                  options: {
                    orderBy: { position: "asc" },
                    select: {
                      label: true,
                      votes: { select: { userId: true } },
                      guestVotes: { select: { guestId: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      availability: { distinct: ["tripId"], select: { tripId: true } },
      tripPreferences: { select: { tripId: true } },
      conversationReads: {
        where: { conversation: { comments: { some: recent } } },
        select: { conversationId: true, readAt: true },
      },
      tripEmailItems: { select: { tripId: true, key: true, sentAt: true } },
    },
  });

  return users
    .map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      lastTripEmailOn: user.lastTripEmailOn,
      items: user.memberships.flatMap(({ createdAt, trip }) =>
        planTrip(
          {
            ...trip,
            memberCount: trip._count.members,
            joinedAt: createdAt,
            markedDays: user.availability.some((a) => a.tripId === trip.id),
            answeredQuestions: user.tripPreferences.some((p) => p.tripId === trip.id),
            polls: trip.polls.map(({ options, ...poll }) => ({
              ...poll,
              voted: options.some((o) => o.votes.some((v) => v.userId === user.id)),
              leaders: leadingOptions(options).map((o) => o.label),
            })),
            unreadComments: trip.conversations
              .flatMap(({ id, activities, ideas, comments }) => {
                const about = activities[0] ?? ideas[0];
                const readAt = user.conversationReads.find((r) => r.conversationId === id)?.readAt;
                return unreadComments(comments, {
                  userId: user.id,
                  joinedAt: createdAt,
                  readAt,
                }).map((comment) => ({
                  createdAt: comment.createdAt,
                  author: comment.author?.name ?? "Someone",
                  about: about?.title ?? "the trip",
                  onIdea: activities.length === 0,
                }));
              })
              .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
            sent: user.tripEmailItems.filter((item) => item.tripId === trip.id),
          },
          now,
        ),
      ),
    }))
    .filter((user) => user.items.length > 0)
    .sort((a, b) => urgency(a.items) - urgency(b.items));
}

/**
 * Marks the person as emailed today and records what they're told, leaving
 * out trips they were taken off or archived since the queue was read. Null
 * when nothing is left, another run got there first, or they just
 * unsubscribed.
 */
async function claim(planned: Recipient, today: Date): Promise<Recipient | null> {
  return prisma.$transaction(async (tx) => {
    const tripIds = [...new Set(planned.items.map((item) => item.tripId))];
    // Waits for a removal in progress (see lockTrip). Taken before the user
    // row, and in order, so the two can't block each other.
    await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ANY(${tripIds}) ORDER BY id FOR KEY SHARE`;
    const current = await tx.tripMember.findMany({
      where: { userId: planned.id, tripId: { in: tripIds }, archivedAt: null },
      select: { tripId: true },
    });
    const items = planned.items.filter((item) =>
      current.some(({ tripId }) => tripId === item.tripId),
    );
    if (items.length === 0) return null;
    const recipient = { ...planned, items };

    const { count } = await tx.user.updateMany({
      where: { id: recipient.id, ...mayEmail(today) },
      data: { lastTripEmailOn: today },
    });
    if (count === 0) return null;
    await tx.tripEmailItem.createMany({
      data: recipient.items.map(({ tripId, key }) => ({
        userId: recipient.id,
        tripId,
        key,
      })),
    });
    return recipient;
  }).catch((error) => {
    // Such as a trip deleted since it was read; the next run starts fresh.
    reportError("claimReminder", error);
    return null;
  });
}

/** Undoes a claim whose email was refused, so a later run tries again. */
async function release(recipient: Recipient): Promise<void> {
  await prisma.$transaction([
    prisma.user.update({
      where: { id: recipient.id },
      data: { lastTripEmailOn: recipient.lastTripEmailOn },
    }),
    prisma.tripEmailItem.deleteMany({
      where: {
        userId: recipient.id,
        OR: recipient.items.map(({ tripId, key }) => ({ tripId, key })),
      },
    }),
  ]);
}

/**
 * "unknown" means no answer came back: the email may have gone out, and
 * missing one is better than getting it twice.
 */
async function deliver(
  config: ReminderConfig,
  recipient: Recipient,
  content: EmailContent,
  unsubscribe: string,
  today: Date,
): Promise<"sent" | "refused" | "limited" | "unknown"> {
  let response: Response;
  try {
    response = await sendEmail({
      apiKey: config.apiKey,
      idempotencyKey: `trips-${recipient.id}-${today.toISOString().slice(0, 10)}`,
      from: config.from,
      to: [recipient.email],
      ...content,
      headers: {
        // Gives mail apps their own unsubscribe button (RFC 8058).
        "List-Unsubscribe": `<${config.appUrl}/api/unsubscribe?${unsubscribe}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
  } catch (error) {
    reportError("sendReminder", error);
    return "unknown";
  }
  if (response.ok) return "sent";
  // The status only: Resend's message can repeat the person's address.
  reportError("sendReminder", new Error(`Resend answered ${response.status}`));
  return response.status === 429 ? "limited" : "refused";
}
