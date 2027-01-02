import type { Prisma } from "@/generated/prisma/client";
import type { NoticeChannel } from "@/generated/prisma/enums";
import { unreadComments } from "@/lib/comments";
import type { Tx } from "@/lib/membership";
import { leadingOptions } from "@/lib/polls";
import { prisma } from "@/lib/prisma";
import { NEWS_DAYS, planTrip, urgency, type NewsItem } from "@/lib/reminders/plan";

export interface PersonWithNews {
  id: string;
  email: string;
  name: string | null;
  lastTripEmailOn: Date | null;
  items: NewsItem[];
}

/** The people among `who` with something to hear about `trips`, most urgent first. */
export async function findPeopleWithNews(
  channel: NoticeChannel,
  who: Prisma.UserWhereInput,
  trips: Prisma.TripWhereInput,
  now: Date,
): Promise<PersonWithNews[]> {
  // Not trips the person archived.
  const memberships = { archivedAt: null, trip: trips } satisfies Prisma.TripMemberWhereInput;

  const recent = {
    createdAt: { gt: new Date(now.getTime() - NEWS_DAYS * 86_400_000) },
  } satisfies Prisma.CommentWhereInput;

  const users = await prisma.user.findMany({
    where: {
      ...who,
      deletedAt: null,
      memberships: { some: memberships },
    },
    select: {
      id: true,
      email: true,
      name: true,
      lastTripEmailOn: true,
      memberships: {
        where: memberships,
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
      tripEmailItems: {
        where: { channel },
        select: { tripId: true, key: true, sentAt: true },
      },
      pushDevices: {
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
        take: 1,
      },
    },
  });

  return users
    .map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      lastTripEmailOn: user.lastTripEmailOn,
      items: user.memberships.flatMap(({ createdAt, trip }) => {
        // Turning notifications on doesn't bring up what happened before.
        const joinedAt = new Date(
          Math.max(
            createdAt.getTime(),
            channel === "PUSH" ? (user.pushDevices[0]?.createdAt.getTime() ?? 0) : 0,
          ),
        );
        return planTrip(
          {
            ...trip,
            memberCount: trip._count.members,
            joinedAt,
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
                  joinedAt,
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
          channel,
        );
      }),
    }))
    .filter((user) => user.items.length > 0)
    .sort((a, b) => urgency(a.items) - urgency(b.items));
}

/**
 * Leaves out news about trips they were taken off or archived since it was
 * found. Call this before locking the user row, and in the transaction that
 * records the news.
 */
export async function stillTheirs(
  tx: Tx,
  userId: string,
  items: NewsItem[],
): Promise<NewsItem[]> {
  const tripIds = [...new Set(items.map((item) => item.tripId))];
  // Waits for a removal in progress (see lockTrip). In order, so that two of
  // these can't block each other.
  await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ANY(${tripIds}) ORDER BY id FOR KEY SHARE`;
  const current = await tx.tripMember.findMany({
    where: { userId, tripId: { in: tripIds }, archivedAt: null },
    select: { tripId: true },
  });
  return items.filter((item) => current.some(({ tripId }) => tripId === item.tripId));
}
