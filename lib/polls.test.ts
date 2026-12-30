import { describe, expect, it } from "vitest";

import type { TripPoll } from "@/types";

import { endOfLocalDay, haveAllVoted, isPollOpen, leadingOptions, localDay, sortPolls, voterCount } from "./polls";

const option = (label: string, ...voters: string[]) => ({
  label,
  votes: voters.map((userId) => ({ userId })),
  guestVotes: [] as { guestId: string }[],
});

describe("polls", () => {
  it("closes at its deadline, and never without one", () => {
    const now = new Date("2030-05-10T12:00:00Z");
    expect(isPollOpen(null, now)).toBe(true);
    expect(isPollOpen(new Date("2030-05-10T12:00:01Z"), now)).toBe(true);
    expect(isPollOpen(now, now)).toBe(false);
  });

  it("finds the winner, every option of a tie, and nothing without votes", () => {
    const names = (...options: ReturnType<typeof option>[]) =>
      leadingOptions(options).map((o) => o.label);
    expect(names(option("Hotel", "a"), option("Cabin", "b", "c"))).toEqual(["Cabin"]);
    expect(names(option("Hotel", "a"), option("Cabin", "b"), option("Tent"))).toEqual(["Hotel", "Cabin"]);
    expect(names(option("Hotel"), option("Cabin"))).toEqual([]);
    const withGuest = { ...option("Tent", "c"), guestVotes: [{ guestId: "g" }] };
    expect(names(option("Hotel", "a"), withGuest)).toEqual(["Tent"]);
  });

  it("counts people, not votes", () => {
    expect(voterCount([option("Hotel", "a", "b"), option("Cabin", "a")])).toBe(2);
  });

  it("knows when every member has voted", () => {
    const members = [{ userId: "a" }, { userId: "b" }];
    expect(haveAllVoted([option("Hotel", "a"), option("Cabin", "b")], members)).toBe(true);
    // "c" voted but has left; "b" hasn't voted.
    expect(haveAllVoted([option("Hotel", "a", "c")], members)).toBe(false);
    expect(haveAllVoted([option("Hotel")], [])).toBe(false);
  });

  it("puts open polls first by deadline, then the latest closed", () => {
    const poll = (id: string, open: boolean, closesAt: string | null) =>
      ({ id, open, closesAt }) as TripPoll;
    const sorted = sortPolls([
      poll("closed-old", false, "2030-05-01T00:00:00Z"),
      poll("open-no-deadline", true, null),
      poll("closed-new", false, "2030-05-09T00:00:00Z"),
      poll("open-later", true, "2030-05-20T00:00:00Z"),
      poll("open-soon", true, "2030-05-11T00:00:00Z"),
    ]);
    expect(sorted.map((p) => p.id)).toEqual([
      "open-soon", "open-later", "open-no-deadline", "closed-new", "closed-old",
    ]);
  });

  it("ends a deadline day at the end of that local day", () => {
    const end = endOfLocalDay("2030-05-10")!;
    expect(localDay(new Date(end))).toBe("2030-05-10");
    expect(new Date(end).getHours()).toBe(23);
    expect(endOfLocalDay("")).toBeNull();
  });
});
