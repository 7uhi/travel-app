import type { NoticeChannel } from "@/generated/prisma/enums";
import { formatDateRange, formatDayDate } from "@/lib/format";

/*
 * Decides what a person hears about a trip, by email or as notifications. Pure,
 * so every rule about who hears what, and how often, is tested without a
 * database or a mailbox.
 */

const DAY_MS = 86_400_000;

/** How many days before a trip its heads-up goes out. */
const UPCOMING_DAYS = 3;
/** News older than this is no longer news, for example after a pause in sending. */
export const NEWS_DAYS = 3;
/** Time to answer unprompted after joining, then between reminders. */
const FIRST_NUDGE_DAYS = 2;
const NUDGE_GAP_DAYS = 7;
const MAX_NUDGES = 3;

/** A poll's reminder goes out this long before it closes... */
const POLL_CLOSING_DAYS = 2;
/** ...or, without a deadline, this long after it was started. */
const POLL_WAITING_DAYS = 2;
/** The most polls one run covers per trip; the others wait for the next. */
const MAX_POLL_ITEMS = 3;

export interface PollFacts {
  id: string;
  question: string;
  createdAt: Date;
  closesAt: Date | null;
  /** Whether this person voted. */
  voted: boolean;
  /** The options with the most votes; empty when nobody voted. */
  leaders: string[];
}

export interface CommentFacts {
  createdAt: Date;
  author: string;
  /** The activity or idea it's on. */
  about: string;
  /** Whether that's still only an idea, so it isn't on the plan. */
  onIdea: boolean;
}

export interface TripFacts {
  id: string;
  title: string;
  destination: string | null;
  startDate: Date | null;
  endDate: Date | null;
  datesSetAt: Date | null;
  destinationSetAt: Date | null;
  memberCount: number;
  joinedAt: Date;
  /** Whether this person marked any free days / answered the trip's questions. */
  markedDays: boolean;
  answeredQuestions: boolean;
  polls: PollFacts[];
  /** The comments they haven't read, oldest first. */
  unreadComments: CommentFacts[];
  /** What they were told about this trip before, on the same channel. */
  sent: { key: string; sentAt: Date }[];
}

export type ItemKind = "upcoming" | "news" | "nudge";

export interface NewsItem {
  tripId: string;
  tripTitle: string;
  kind: ItemKind;
  /** Stored once sent (TripEmailItem.key), so nothing is said twice. */
  key: string;
  headline: string;
  body: string;
  action: string;
  /** Path of the page that `action` opens. */
  path: string;
}

/**
 * What to tell one person about one trip now; usually nothing. Notifications
 * come right away, so they also tell of new polls, and go on during the trip.
 */
export function planTrip(
  trip: TripFacts,
  now: Date,
  channel: NoticeChannel = "EMAIL",
): NewsItem[] {
  const today = Date.parse(now.toISOString().slice(0, 10));
  const start = trip.startDate?.getTime() ?? null;
  // Once a trip is under way, there is nothing left to remind anyone about.
  const underWay = start !== null && start <= today;
  if (underWay && channel === "EMAIL") return [];

  const items: NewsItem[] = [];
  const add = (item: Omit<NewsItem, "tripId" | "tripTitle">) => {
    if (trip.sent.some((s) => s.key === item.key)) return;
    items.push({ tripId: trip.id, tripTitle: trip.title, ...item });
  };
  const isNews = (at: Date | null): at is Date =>
    at !== null &&
    trip.memberCount > 1 &&
    now.getTime() - at.getTime() < NEWS_DAYS * DAY_MS &&
    trip.joinedAt < at;
  const dates =
    trip.startDate && trip.endDate
      ? formatDateRange(trip.startDate.toISOString(), trip.endDate.toISOString())
      : null;
  const path = `/trips/${trip.id}`;

  if (start !== null && !underWay && start - today <= UPCOMING_DAYS * DAY_MS) {
    const day = trip.startDate!.toISOString();
    add({
      kind: "upcoming",
      key: `upcoming:${day.slice(0, 10)}`,
      headline: `${trip.title} starts ${formatDayDate(day)}`,
      body: "Take a last look at the plan and your packing list.",
      action: "See the plan",
      path,
    });
  } else if (dates && isNews(trip.datesSetAt)) {
    add({
      kind: "news",
      key: `dates:${trip.datesSetAt.toISOString()}`,
      headline: `${trip.title} has dates: ${dates}`,
      body: "Your group picked the dates, so you can start planning the days.",
      action: "See the trip",
      path,
    });
  }
  if (trip.destination && isNews(trip.destinationSetAt)) {
    add({
      kind: "news",
      key: `destination:${trip.destinationSetAt.toISOString()}`,
      headline: `${trip.title} is going to ${trip.destination}`,
      body: "Your group picked the destination. Add ideas for things to do there.",
      action: "Add ideas",
      path: `${path}/ideas`,
    });
  }

  planPolls(trip, now, channel)
    .filter((item) => !trip.sent.some((s) => s.key === item.key))
    .slice(0, MAX_POLL_ITEMS)
    .forEach(add);

  const comments = planComments(trip, now);
  if (comments) add(comments);

  const nudge = underWay ? null : planNudge(trip, now);
  if (nudge) add(nudge);
  return items;
}

/** Polls that still need this person's vote, and fresh results. */
function planPolls(
  trip: TripFacts,
  now: Date,
  channel: NoticeChannel,
): Omit<NewsItem, "tripId" | "tripTitle">[] {
  if (trip.memberCount < 2) return [];
  const path = `/trips/${trip.id}/ideas`;

  return trip.polls.flatMap((poll): Omit<NewsItem, "tripId" | "tripTitle">[] => {
    if (poll.closesAt === null || poll.closesAt > now) {
      const due = poll.closesAt
        ? poll.closesAt.getTime() - now.getTime() <= POLL_CLOSING_DAYS * DAY_MS
        : now.getTime() - poll.createdAt.getTime() >= POLL_WAITING_DAYS * DAY_MS;
      if (poll.voted) return [];
      const isNew =
        channel === "PUSH" &&
        now.getTime() - poll.createdAt.getTime() < NEWS_DAYS * DAY_MS &&
        trip.joinedAt < poll.createdAt &&
        !trip.sent.some((s) => s.key === `poll-new:${poll.id}`);
      if (isNew) {
        return [
          {
            kind: "news",
            key: `poll-new:${poll.id}`,
            headline: `${trip.title} has a new poll`,
            body: poll.question,
            action: "Vote now",
            path,
          },
        ];
      }
      if (!due) return [];
      return [
        {
          kind: "nudge",
          key: `poll-vote:${poll.id}`,
          headline: `${trip.title} needs your vote: ${poll.question}`,
          body: poll.closesAt
            ? "Voting closes soon, so pick what works for you."
            : "Your group is waiting for your vote.",
          action: "Vote now",
          path,
        },
      ];
    }

    const fresh = now.getTime() - poll.closesAt.getTime() < NEWS_DAYS * DAY_MS;
    if (!fresh || trip.joinedAt >= poll.closesAt || poll.leaders.length === 0) return [];
    return [
      {
        kind: "news",
        // With the time, so a poll that was reopened announces its new result.
        key: `poll-result:${poll.id}:${poll.closesAt.toISOString()}`,
        headline: `${trip.title} voted: ${poll.question}`,
        body:
          poll.leaders.length === 1
            ? `The winner is ${poll.leaders[0]}.`
            : `It's a tie between ${poll.leaders.join(" and ")}.`,
        action: "See the votes",
        path,
      },
    ];
  });
}

const COMMENTS_KEY = "comments:";

/** Unread comments, each mentioned once. */
function planComments(
  trip: TripFacts,
  now: Date,
): Omit<NewsItem, "tripId" | "tripTitle"> | null {
  // The key holds when the newest comment mentioned was written.
  const mentioned = trip.sent
    .filter(({ key }) => key.startsWith(COMMENTS_KEY))
    .map(({ key }) => Date.parse(key.slice(COMMENTS_KEY.length)));
  const since = Math.max(now.getTime() - NEWS_DAYS * DAY_MS, ...mentioned);
  const fresh = trip.unreadComments.filter(({ createdAt }) => createdAt.getTime() > since);
  const newest = fresh.at(-1);
  if (!newest) return null;

  const path = `/trips/${trip.id}`;
  return {
    kind: "news",
    key: COMMENTS_KEY + newest.createdAt.toISOString(),
    headline: `${trip.title} has ${fresh.length === 1 ? "a new comment" : `${fresh.length} new comments`}`,
    body: `${nameSome(fresh.map((c) => c.author))} wrote about ${nameSome(fresh.map((c) => c.about))}.`,
    action: fresh.length === 1 ? "Read it" : "Read them",
    path: fresh.every((c) => c.onIdea) ? `${path}/ideas` : path,
  };
}

/** "Ana", "Ana and Ben", "Ana, Ben and 3 more" */
function nameSome(all: string[]): string {
  const names = [...new Set(all)];
  if (names.length <= 2) return names.join(" and ");
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

function planNudge(
  trip: TripFacts,
  now: Date,
): Omit<NewsItem, "tripId" | "tripTitle"> | null {
  // Alone on a trip, there is no group waiting.
  if (trip.memberCount < 2) return null;
  const needsDays = trip.startDate === null && !trip.markedDays;
  const needsAnswers = !trip.answeredQuestions;
  if (!needsDays && !needsAnswers) return null;

  const daysSince = (at: Date) => (now.getTime() - at.getTime()) / DAY_MS;
  if (daysSince(trip.joinedAt) < FIRST_NUDGE_DAYS) return null;
  const nudges = trip.sent.filter((s) => s.key.startsWith("nudge:"));
  if (nudges.length >= MAX_NUDGES) return null;
  // Runs drift within an hour, so a week can come out a little short.
  if (nudges.some((s) => daysSince(s.sentAt) < NUDGE_GAP_DAYS - 0.5)) return null;

  const path = `/trips/${trip.id}`;
  return {
    kind: "nudge",
    key: `nudge:${nudges.length + 1}`,
    headline: needsDays
      ? `When are you free for ${trip.title}?`
      : `What would you like to do on ${trip.title}?`,
    body: needsDays
      ? `Mark the days that work for you, so your group can pick dates.${
          needsAnswers ? " There are a few quick questions about the trip too." : ""
        }`
      : "Answer a few quick questions, so the plan works for everyone.",
    action: needsDays ? "Mark your days" : "Answer the questions",
    path: needsDays ? path : `${path}/preferences`,
  };
}

const URGENCY: ItemKind[] = ["upcoming", "news", "nudge"];

/** Lower goes first, for days with more emails than may be sent. */
export function urgency(items: NewsItem[]): number {
  return Math.min(...items.map((item) => URGENCY.indexOf(item.kind)));
}
