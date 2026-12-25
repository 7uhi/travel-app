import { describe, expect, it } from "vitest";

import { safeLocalPath, signInReturnPath } from "@/lib/navigation";

describe("safeLocalPath", () => {
  it("keeps in-app paths with their query and hash", () => {
    expect(safeLocalPath("/trips/abc/preferences?tab=1#top", "/trips")).toBe(
      "/trips/abc/preferences?tab=1#top",
    );
  });

  it("rejects other origins however they're spelled", () => {
    for (const next of [
      "//evil.example",
      "/\\evil.example",
      "/\\/evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "https://evil.example",
      "evil.example",
      "",
    ]) {
      expect(safeLocalPath(next, "/trips")).toBe("/trips");
    }
  });

  it("falls back for missing or non-string values", () => {
    expect(safeLocalPath(undefined, "/trips")).toBe("/trips");
    expect(safeLocalPath(["/trips/x"], "/trips")).toBe("/trips");
  });
});

describe("signInReturnPath", () => {
  it("keeps the path of the page that asked for sign-in", () => {
    expect(signInReturnPath("/invite/abc")).toBe("/invite/abc");
    expect(signInReturnPath("https://roam.example/trips/1?tab=x")).toBe("/trips/1?tab=x");
  });

  it("falls back to the trip list and never leaves the app", () => {
    for (const value of [undefined, "", "nonsense", "https://roam.example/", "javascript:alert(1)"]) {
      expect(signInReturnPath(value)).toBe("/trips");
    }
    expect(signInReturnPath("https://evil.example//evil.example")).toBe("/trips");
    expect(signInReturnPath("//evil.example")).toBe("/trips");
    expect(signInReturnPath("https://evil.example/phish")).toBe("/phish");
  });
});
