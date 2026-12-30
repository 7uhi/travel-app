import { describe, expect, it } from "vitest";

import { splitLinks, unreadComments } from "./comments";

const at = (time: string) => new Date(`2030-05-10T${time}:00Z`);

describe("unreadComments", () => {
  const comments = [
    { authorId: "ana", createdAt: at("10:00") },
    { authorId: "ben", createdAt: at("11:00") },
    { authorId: null, createdAt: at("12:00") },
  ];
  const unread = (joinedAt: Date, readAt?: Date) =>
    unreadComments(comments, { userId: "ana", joinedAt, readAt }).map((c) => c.createdAt);

  it("counts other people's, after the newest one read", () => {
    expect(unread(at("09:00"))).toEqual([at("11:00"), at("12:00")]);
    expect(unread(at("09:00"), at("11:00"))).toEqual([at("12:00")]);
    expect(unread(at("09:00"), at("12:00"))).toEqual([]);
  });

  it("leaves out what was said before someone joined", () => {
    expect(unread(at("11:30"))).toEqual([at("12:00")]);
  });
});

describe("splitLinks", () => {
  const links = (text: string) => splitLinks(text).flatMap(({ href }) => href ?? []);

  it("finds web addresses without the punctuation around them", () => {
    expect(splitLinks("Look: https://a.example/x?y=1. Nice!")).toEqual([
      { text: "Look: ", href: null },
      { text: "https://a.example/x?y=1", href: "https://a.example/x?y=1" },
      { text: ". Nice!", href: null },
    ]);
    expect(links("(http://a.example) https://b.example/z/")).toEqual([
      "http://a.example",
      "https://b.example/z/",
    ]);
  });

  it("leaves everything else as text", () => {
    expect(splitLinks("javascript:alert(1) a.example")).toEqual([
      { text: "javascript:alert(1) a.example", href: null },
    ]);
  });
});
