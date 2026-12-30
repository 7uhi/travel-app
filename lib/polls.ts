import type { TripPoll } from "@/types";

export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 10;
export const MAX_QUESTION_LENGTH = 120;
export const MAX_OPTION_LENGTH = 80;
export const MAX_GUEST_NAME_LENGTH = 40;

export function isPollOpen(closesAt: Date | null, now: Date): boolean {
  return closesAt === null || closesAt > now;
}

interface Votes {
  votes: unknown[];
  guestVotes: unknown[];
}

/** An option's votes from members and guests together. */
export const voteCount = ({ votes, guestVotes }: Votes): number =>
  votes.length + guestVotes.length;

/** The options with the most votes: several on a tie, none without votes. */
export function leadingOptions<T extends Votes>(options: T[]): T[] {
  return topBy(options, voteCount);
}

export function topBy<T>(options: T[], count: (option: T) => number): T[] {
  const most = Math.max(0, ...options.map(count));
  return most === 0 ? [] : options.filter((option) => count(option) === most);
}

/** How a closed poll ended, given its leading options. */
export function pollResult(leaders: { label: string }[]): string {
  if (leaders.length === 0) return "Nobody voted";
  if (leaders.length === 1) return `${leaders[0].label} won`;
  return `It's a tie: ${leaders.map((option) => option.label).join(", ")}`;
}

/** Open polls first, the soonest deadline on top; then closed ones, latest first. */
export function sortPolls(polls: TripPoll[]): TripPoll[] {
  const deadline = (poll: TripPoll) =>
    poll.closesAt ? Date.parse(poll.closesAt) : Number.MAX_VALUE;
  return [...polls].sort((a, b) => {
    if (a.open !== b.open) return a.open ? -1 : 1;
    return a.open ? deadline(a) - deadline(b) : deadline(b) - deadline(a);
  });
}

/** How many different members voted. */
export function voterCount(options: { votes: { userId: string }[] }[]): number {
  return new Set(options.flatMap((o) => o.votes.map((v) => v.userId))).size;
}

/** Whether every member has voted. Guests don't count: nobody knows how many there are. */
export function haveAllVoted(
  options: { votes: { userId: string }[] }[],
  members: { userId: string }[],
): boolean {
  const voters = new Set(options.flatMap((o) => o.votes.map((v) => v.userId)));
  return members.length > 0 && members.every(({ userId }) => voters.has(userId));
}

/**
 * A deadline picked as a day ("YYYY-MM-DD") means the end of that day where
 * the person picking it is, so this runs in their browser.
 */
export function endOfLocalDay(day: string): string | null {
  const end = new Date(`${day}T23:59:00`);
  return Number.isNaN(end.getTime()) ? null : end.toISOString();
}

/** The local calendar day of a moment, as a date input's value. */
export function localDay(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}
