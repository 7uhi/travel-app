import { describe, expect, it } from "vitest";

import { mapsSearchUrl } from "./maps";

const query = (location: string, destination: string | null) => {
  const url = new URL(mapsSearchUrl(location, destination));
  expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
  expect(url.searchParams.get("api")).toBe("1");
  return url.searchParams.get("query");
};

describe("mapsSearchUrl", () => {
  it("adds the destination to a bare place name", () => {
    expect(query("Central Market", "Lisbon, Portugal")).toBe(
      "Central Market, Lisbon, Portugal",
    );
  });

  it("leaves addresses and places that name the destination alone", () => {
    expect(query("JFK Airport, New York", "Lisbon, Portugal")).toBe("JFK Airport, New York");
    expect(query("lisbon airport", "Lisbon, Portugal")).toBe("lisbon airport");
  });

  it("searches the place alone while the destination is undecided", () => {
    expect(query(" Central Market ", null)).toBe("Central Market");
    expect(query("Central Market", " ")).toBe("Central Market");
  });

  it("keeps characters that would otherwise change the URL", () => {
    expect(query("Fish & Chips #1? 100%", null)).toBe("Fish & Chips #1? 100%");
  });
});
