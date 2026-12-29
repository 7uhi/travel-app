import type { TripPoll } from "@/types";

export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 10;
export const MAX_QUESTION_LENGTH = 120;
export const MAX_OPTION_LENGTH = 80;

export function isPollOpen(closesAt: Date | null, now: Date): boolean {
  return closesAt === null || closesAt > now;
}

/** The options with the most votes: several on a tie, none without votes. */
export function leadingOptions<T extends { votes: unknown[] }>(options: T[]): T[] {
  const most = Math.max(0, ...options.map((option) => option.votes.length));
  return most === 0 ? [] : options.filter((option) => option.votes.length === most);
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

/** How many different people voted. */
export function voterCount(options: { votes: { userId: string }[] }[]): number {
  return new Set(options.flatMap((o) => o.votes.map((v) => v.userId))).size;
}

/** Whether every member has voted. */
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
