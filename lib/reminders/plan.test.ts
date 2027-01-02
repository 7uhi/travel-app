import { describe, expect, it } from "vitest";

import { planTrip, urgency, type PollFacts, type TripFacts } from "./plan";

const NOW = new Date("2030-05-10T15:20:00Z");
const at = (iso: string) => new Date(iso);

/** A two-person trip, a month out, with nothing to tell this member. */
const trip = (facts: Partial<TripFacts> = {}): TripFacts => ({
  id: "t1",
  title: "Lisbon weekend",
  destination: "Lisbon, Portugal",
  startDate: at("2030-06-10"),
  endDate: at("2030-06-13"),
  datesSetAt: null,
  destinationSetAt: null,
  memberCount: 2,
  joinedAt: at("2030-05-01T12:00:00Z"),
  markedDays: false,
  answeredQuestions: true,
  polls: [],
  unreadComments: [],
  sent: [],
  ...facts,
});
const poll = (facts: Partial<TripFacts> = {}) =>
  trip({ startDate: null, endDate: null, ...facts });
const keys = (facts: TripFacts, now = NOW) => planTrip(facts, now).map((i) => i.key);

describe("planTrip as notifications", () => {
  const push = (facts: TripFacts, now = NOW) => planTrip(facts, now, "PUSH");
  const question: PollFacts = {
    id: "p1",
    question: "Where do we stay?",
    createdAt: at("2030-05-10T15:00:00Z"),
    closesAt: at("2030-05-13T15:00:00Z"),
    voted: false,
    leaders: [],
  };

  it("tells of a new poll, then reminds those who haven't voted", () => {
    const facts = trip({ polls: [question] });
    expect(keys(facts)).toEqual([]);
    expect(push(facts)).toMatchObject([
      { kind: "news", key: "poll-new:p1", headline: "Lisbon weekend has a new poll", body: "Where do we stay?" },
    ]);
    expect(push(trip({ polls: [{ ...question, voted: true }] }))).toEqual([]);
    expect(push({ ...facts, joinedAt: NOW })).toEqual([]);

    const told = { ...facts, sent: [{ key: "poll-new:p1", sentAt: NOW }] };
    expect(push(told)).toEqual([]);
    expect(push(told, at("2030-05-12T15:20:00Z")).map((i) => i.key)).toEqual(["poll-vote:p1"]);
  });

  it("goes on with polls and comments during the trip, without reminders", () => {
    const comment = { createdAt: at("2030-05-10T15:10:00Z"), author: "Ana", about: "Dinner", onIdea: false };
    const facts = trip({
      startDate: at("2030-05-09"),
      endDate: at("2030-05-12"),
      answeredQuestions: false,
      polls: [question],
      unreadComments: [comment],
    });
    expect(push(facts).map((i) => i.key)).toEqual(["poll-new:p1", "comments:2030-05-10T15:10:00.000Z"]);
    expect(keys(facts)).toEqual([]);
  });
});

describe("planTrip", () => {
  it("says nothing when there's nothing new", () => {
    expect(keys(trip())).toEqual([]);
  });

  it("announces a trip from three days before until the day before, once", () => {
    const start = (day: string) => trip({ startDate: at(day), endDate: at("2030-05-20") });
    expect(keys(start("2030-05-14"))).toEqual([]);
    expect(keys(start("2030-05-13"))).toEqual(["upcoming:2030-05-13"]);
    expect(keys(start("2030-05-11"))).toEqual(["upcoming:2030-05-11"]);
    expect(keys(start("2030-05-10"))).toEqual([]);
    const sent = [{ key: "upcoming:2030-05-13", sentAt: NOW }];
    expect(keys({ ...start("2030-05-13"), sent })).toEqual([]);
  });

  it("announces dates and a destination the group just settled", () => {
    const settled = trip({
      datesSetAt: at("2030-05-10T08:00:00Z"),
      destinationSetAt: at("2030-05-09T20:00:00Z"),
    });
    const items = planTrip(settled, NOW);
    expect(items.map((i) => i.headline)).toEqual([
      expect.stringMatching(/^Lisbon weekend has dates: Jun 10/),
      "Lisbon weekend is going to Lisbon, Portugal",
    ]);
    expect(planTrip({ ...settled, sent: items.map((i) => ({ key: i.key, sentAt: NOW })) }, NOW)).toEqual([]);
  });

  it("keeps old news, and news from before someone joined or with nobody else there, to itself", () => {
    const datesSetAt = at("2030-05-10T08:00:00Z");
    expect(keys(trip({ datesSetAt: at("2030-05-05T08:00:00Z") }))).toEqual([]);
    expect(keys(trip({ datesSetAt, joinedAt: at("2030-05-10T09:00:00Z") }))).toEqual([]);
    expect(keys(trip({ datesSetAt, memberCount: 1 }))).toEqual([]);
  });

  it("asks for free days, or else for answers, two days after joining", () => {
    const [days] = planTrip(poll({ answeredQuestions: false }), NOW);
    expect(days).toMatchObject({ action: "Mark your days", path: "/trips/t1" });
    expect(days.body).toContain("a few quick questions");
    const [answers] = planTrip(poll({ markedDays: true, answeredQuestions: false }), NOW);
    expect(answers).toMatchObject({ action: "Answer the questions", path: "/trips/t1/preferences" });

    expect(keys(poll({ joinedAt: at("2030-05-09T12:00:00Z") }))).toEqual([]);
    expect(keys(poll({ markedDays: true }))).toEqual([]);
    expect(keys(poll({ memberCount: 1 }))).toEqual([]);
  });

  it("repeats that at most three times, a week apart", () => {
    const nudge = (n: number, day: string) => ({ key: `nudge:${n}`, sentAt: at(`${day}T15:40:00Z`) });
    expect(keys(poll({ sent: [nudge(1, "2030-05-04")] }))).toEqual([]);
    // Sent 20 minutes later in the hour than today's run.
    expect(keys(poll({ sent: [nudge(1, "2030-05-03")] }))).toEqual(["nudge:2"]);
    const three = [nudge(1, "2030-04-12"), nudge(2, "2030-04-19"), nudge(3, "2030-04-26")];
    expect(keys(poll({ sent: three }))).toEqual([]);
  });

  describe("polls", () => {
    const question = (facts: Partial<PollFacts> = {}): PollFacts => ({
      id: "p1",
      question: "Where should we stay?",
      createdAt: at("2030-05-09T12:00:00Z"),
      closesAt: at("2030-05-12T03:59:00Z"),
      voted: false,
      leaders: [],
      ...facts,
    });
    const polls = (...list: PollFacts[]) => trip({ polls: list });

    it("asks for a vote once, in the two days before the deadline", () => {
      expect(planTrip(polls(question()), NOW)).toMatchObject([
        { key: "poll-vote:p1", action: "Vote now", path: "/trips/t1/ideas" },
      ]);
      expect(keys(polls(question({ voted: true })))).toEqual([]);
      expect(keys(polls(question({ closesAt: at("2030-05-13T03:59:00Z") })))).toEqual([]);
      expect(keys({ ...polls(question()), sent: [{ key: "poll-vote:p1", sentAt: NOW }] })).toEqual([]);
      expect(keys({ ...polls(question()), memberCount: 1 })).toEqual([]);
    });

    it("waits two days when there's no deadline", () => {
      expect(keys(polls(question({ closesAt: null })))).toEqual([]);
      const older = question({ closesAt: null, createdAt: at("2030-05-08T12:00:00Z") });
      expect(keys(polls(older))).toEqual(["poll-vote:p1"]);
    });

    it("announces a fresh result, or a tie, to those who were there", () => {
      const closed = (facts: Partial<PollFacts> = {}) =>
        question({ closesAt: at("2030-05-10T03:59:00Z"), leaders: ["Cabin"], ...facts });
      expect(planTrip(polls(closed()), NOW)[0].body).toBe("The winner is Cabin.");
      expect(planTrip(polls(closed({ leaders: ["Cabin", "Hotel"] })), NOW)[0].body).toBe(
        "It's a tie between Cabin and Hotel.",
      );
      expect(keys(polls(closed({ leaders: [] })))).toEqual([]);
      expect(keys(polls(closed({ closesAt: at("2030-05-05T03:59:00Z") })))).toEqual([]);
      expect(keys({ ...polls(closed()), joinedAt: at("2030-05-10T09:00:00Z") })).toEqual([]);
    });

    it("covers three at a time and leaves the rest for the next email", () => {
      const many = polls(...["a", "b", "c", "d"].map((id) => question({ id })));
      const first = keys(many);
      expect(first).toEqual(["poll-vote:a", "poll-vote:b", "poll-vote:c"]);
      const sent = first.map((key) => ({ key, sentAt: NOW }));
      expect(keys({ ...many, sent })).toEqual(["poll-vote:d"]);
    });
  });

  describe("comments", () => {
    const comment = (author: string, about: string, createdAt: string, onIdea = false) => ({
      author,
      about,
      createdAt: at(createdAt),
      onIdea,
    });
    const ana = comment("Ana", "Tram 28", "2030-05-09T12:00:00Z");
    const ben = comment("Ben", "Fado night", "2030-05-10T12:00:00Z", true);

    it("sums up the ones not read yet", () => {
      expect(planTrip(trip({ unreadComments: [ana] }), NOW)).toMatchObject([
        {
          key: "comments:2030-05-09T12:00:00.000Z",
          headline: "Lisbon weekend has a new comment",
          body: "Ana wrote about Tram 28.",
          path: "/trips/t1",
        },
      ]);
      const more = [ana, ana, ben, comment("Cy", "Tram 28", "2030-05-10T13:00:00Z")];
      expect(planTrip(trip({ unreadComments: more }), NOW)).toMatchObject([
        {
          headline: "Lisbon weekend has 4 new comments",
          body: "Ana, Ben and 1 more wrote about Tram 28 and Fado night.",
        },
      ]);
      expect(planTrip(trip({ unreadComments: [ben] }), NOW)[0].path).toBe("/trips/t1/ideas");
    });

    it("mentions each one once, and none older than three days", () => {
      const sent = [{ key: "comments:2030-05-09T12:00:00.000Z", sentAt: NOW }];
      expect(keys(trip({ unreadComments: [ana], sent }))).toEqual([]);
      expect(planTrip(trip({ unreadComments: [ana, ben], sent }), NOW)[0].body).toBe(
        "Ben wrote about Fado night.",
      );
      expect(keys(trip({ unreadComments: [comment("Ana", "x", "2030-05-07T12:00:00Z")] }))).toEqual([]);
    });
  });

  it("puts a trip about to start ahead of news and reminders", () => {
    const soon = planTrip(trip({ startDate: at("2030-05-12"), answeredQuestions: false }), NOW);
    const asked = planTrip(poll(), NOW);
    expect(soon.map((i) => i.kind)).toEqual(["upcoming", "nudge"]);
    expect(urgency(soon)).toBeLessThan(urgency(asked));
  });
});
