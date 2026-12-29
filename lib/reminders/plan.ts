import { formatDateRange, formatDayDate } from "@/lib/format";

/*
 * Decides what a person's next trip email says. Pure, so every rule about who
 * hears what, and how often, is tested without a database or a mailbox.
 */

const DAY_MS = 86_400_000;

/** How many days before a trip its heads-up goes out. */
const UPCOMING_DAYS = 3;
/** News older than this is no longer news, for example after a pause in sending. */
const NEWS_DAYS = 3;
/** Time to answer unprompted after joining, then between reminders. */
const FIRST_NUDGE_DAYS = 2;
const NUDGE_GAP_DAYS = 7;
const MAX_NUDGES = 3;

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
  /** What earlier emails told them about this trip. */
  sent: { key: string; sentAt: Date }[];
}

export type ItemKind = "upcoming" | "news" | "nudge";

export interface EmailItem {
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

/** What to tell one person about one trip today; usually nothing. */
export function planTrip(trip: TripFacts, now: Date): EmailItem[] {
  const today = Date.parse(now.toISOString().slice(0, 10));
  const start = trip.startDate?.getTime() ?? null;
  // Once a trip is under way, there is nothing left to remind anyone about.
  if (start !== null && start <= today) return [];

  const items: EmailItem[] = [];
  const add = (item: Omit<EmailItem, "tripId" | "tripTitle">) => {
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

  if (start !== null && start - today <= UPCOMING_DAYS * DAY_MS) {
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

  const nudge = planNudge(trip, now);
  if (nudge) add(nudge);
  return items;
}

function planNudge(
  trip: TripFacts,
  now: Date,
): Omit<EmailItem, "tripId" | "tripTitle"> | null {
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
export function urgency(items: EmailItem[]): number {
  return Math.min(...items.map((item) => URGENCY.indexOf(item.kind)));
}
