import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  arePlaceSuggestionsEnabled,
  findPlaces,
  locatePlace,
  takeLookup,
  toDestinations,
  toSuggestions,
  USER_DAILY_LOOKUPS,
} from "./places";

describe("takeLookup", () => {
  it("gives each person a daily share that starts over the next day", () => {
    const today = new Date("2030-06-01T12:00:00Z");
    for (let i = 0; i < USER_DAILY_LOOKUPS; i++) expect(takeLookup("a", 1, today)).toBe(true);
    expect(takeLookup("a", 1, today)).toBe(false);
    expect(takeLookup("b", 1, today)).toBe(true);
    expect(takeLookup("a", 1, new Date("2030-06-02T00:00:00Z"))).toBe(true);
  });
});

describe("toDestinations", () => {
  const values = (...args: Parameters<typeof toDestinations>) =>
    toDestinations(...args).map((s) => s.value);

  it("offers a matching country first, then cities and regions with theirs", () => {
    expect(
      values(
        "mexi",
        [{ result_type: "country", country: "Mexico" }],
        [
          { result_type: "city", city: "Mexico City", country: "Mexico" },
          { result_type: "state", state: "New Mexico", country: "United States" },
        ],
      ),
    ).toEqual(["Mexico", "Mexico City, Mexico", "New Mexico, United States"]);
  });

  it("tells apart same-named cities by state where people do", () => {
    const portland = { result_type: "city", city: "Portland", country: "United States", country_code: "us" };
    expect(
      toDestinations("portland", [], [
        { ...portland, state: "Oregon" },
        { ...portland, state: "Maine" },
        { ...portland, state: "Maine" },
      ]),
    ).toEqual([
      { value: "Portland, Oregon", title: "Portland", detail: "Oregon, United States" },
      { value: "Portland, Maine", title: "Portland", detail: "Maine, United States" },
    ]);
  });

  it("leaves out districts, postcodes, and countries that don't match the text", () => {
    expect(
      values(
        "paris",
        [{ result_type: "country", country: "Palau" }],
        [
          { result_type: "postcode", name: "75001", country: "France" },
          { result_type: "suburb", name: "Paris 5e", country: "France" },
          { result_type: "city", city: "Paris", state: "Ile-de-France", country: "France", country_code: "fr" },
        ],
      ),
    ).toEqual(["Paris, France"]);
  });

  it("matches a country by any word and without accents", () => {
    expect(values("korea", [{ result_type: "country", country: "South Korea" }], [])).toHaveLength(1);
    expect(values("turki", [{ result_type: "country", country: "Türkiye" }], [])).toHaveLength(1);
  });
});

describe("toSuggestions", () => {
  it("saves a place with its city, so a maps search can find it", () => {
    expect(
      toSuggestions([
        { name: "Pena Palace", city: "Sintra", address_line2: "2710-609 Sintra, Portugal", lat: 38.8, lon: -9.4 },
      ]),
    ).toEqual([
      {
        value: "Pena Palace, Sintra",
        title: "Pena Palace",
        detail: "2710-609 Sintra, Portugal",
        position: [-9.4, 38.8],
      },
    ]);
  });

  it("doesn't repeat a city the name already has", () => {
    const [porto] = toSuggestions([{ name: "Porto Cathedral", city: "Porto" }]);
    expect(porto.value).toBe("Porto Cathedral");
  });

  it("uses the street address when a place has no name, and skips one with neither", () => {
    const found = toSuggestions([{ address_line1: "Rua Augusta 10", city: "Lisbon" }, { city: "Lisbon" }]);
    expect(found.map((s) => s.value)).toEqual(["Rua Augusta 10, Lisbon"]);
  });

  it("drops duplicates and keeps the saved text within the 80 characters an idea allows", () => {
    const name = "x".repeat(75);
    const long = { name, city: "Lisbon" };
    expect(toSuggestions([long, long]).map((s) => s.value)).toEqual([name]);
    expect(toSuggestions([{ name: "y".repeat(120) }])[0].value).toHaveLength(80);
  });
});

describe("findPlaces", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const urls = () => fetchMock.mock.calls.map(([url]) => new URL(String(url)));

  beforeEach(() => {
    vi.stubEnv("GEOAPIFY_API_KEY", "secret-key");
    vi.stubGlobal("fetch", fetchMock.mockReset());
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("puts places near the destination first", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ results: [{ lat: 38.7, lon: -9.1 }] }))
      .mockResolvedValueOnce(Response.json({ results: [{ name: "Time Out Market" }] }));

    const found = await findPlaces("time out", "Lisbon, Portugal");

    expect(found.map((s) => s.title)).toEqual(["Time Out Market"]);
    const [destination, search] = urls();
    expect(destination.searchParams.get("text")).toBe("Lisbon, Portugal");
    expect(search.searchParams.get("text")).toBe("time out");
    expect(search.searchParams.get("bias")).toBe("proximity:-9.1,38.7");
  });

  it("still searches when the destination can't be placed", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ results: [{ name: "Time Out Market" }] }));

    expect(await findPlaces("time out", "Somewhere warm")).toHaveLength(1);
    expect(urls()[1].searchParams.has("bias")).toBe(false);
  });

  it("fails without revealing the key or the typed text", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    await expect(findPlaces("my home", "")).rejects.toThrow(/^Geoapify answered 429$/);
  });

  it("is off without a key", () => {
    vi.stubEnv("GEOAPIFY_API_KEY", " ");
    expect(arePlaceSuggestionsEnabled()).toBe(false);
  });
});

describe("locatePlace", () => {
  const tower = {
    name: "Tokyo Tower",
    city: "Minato",
    address_line2: "Shibakoen 4, Minato, 105-0011, Japan",
    lat: 35.6586,
    lon: 139.7454,
  };
  const minato = {
    city: "Minato",
    lat: 35.66,
    lon: 139.75,
    rank: { confidence: 0.5, match_type: "match_by_city_or_disrict" },
  };
  const answer = (search: object[], suggested: object[]) => {
    const fetchMock = vi.fn<typeof fetch>(async (url) =>
      Response.json({ results: String(url).includes("/autocomplete?") ? suggested : search }),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  afterEach(() => vi.unstubAllGlobals());

  it.each([[[]], [[minato]]])("finds a landmark the address search misses", async (search) => {
    const fetchMock = answer(search, [{ ...tower, name: "Tokyo Tower Parking", lat: 1 }, tower]);
    expect(await locatePlace("Tokyo Tower, Minato", "")).toEqual([139.7454, 35.6586]);
    const url = new URL(String(fetchMock.mock.calls[1][0]));
    expect(url.searchParams.get("text")).toBe("Tokyo Tower");
  });

  it("knows a place by its name alone, its city, or its country", async () => {
    answer([], [tower]);
    for (const text of ["tokyo tower", "Tokyo Tower, Minato, Tokyo", "Tokyo Tower, Japan"]) {
      expect(await locatePlace(text, "")).toEqual([139.7454, 35.6586]);
    }
  });

  describe("when only the trip says where", () => {
    const monument = {
      name: "Washington Monument",
      city: "Washington",
      state: "District of Columbia",
      country: "United States",
      lat: 38.8895,
      lon: -77.0353,
    };
    /** The destination is a search too, so it gets an answer of its own. */
    const onTrip = (destination: object, suggested: object[]) =>
      vi.stubGlobal(
        "fetch",
        vi.fn<typeof fetch>(async (url) => {
          const { pathname, searchParams } = new URL(String(url));
          if (pathname.endsWith("/autocomplete")) return Response.json({ results: suggested });
          const isDestination = !searchParams.has("bias");
          return Response.json({ results: isDestination ? [destination] : [minato] });
        }),
      );
    const dc = { lat: 38.895, lon: -77.0366 };
    const tokyo = { lat: 35.6769, lon: 139.7639 };

    it("takes a place near the destination, however that is written", async () => {
      const house = { ...monument, name: "White House", lat: 38.8977, lon: -77.0365 };
      onTrip(dc, [monument, house]);
      const dcText = "Washington D.C.";
      expect(await locatePlace(`Washington Monument, ${dcText}`, dcText)).toEqual([-77.0353, 38.8895]);
      expect(await locatePlace(`White House, ${dcText}`, dcText)).toEqual([-77.0365, 38.8977]);
    });

    it("takes a far one only if its name says its city", async () => {
      const diner = { ...monument, name: "White House", lat: 38.8977, lon: -77.0365 };
      onTrip(tokyo, [monument, diner]);
      expect(await locatePlace("Washington Monument, Tokyo, Japan", "Tokyo, Japan")).toEqual([-77.0353, 38.8895]);
      expect(await locatePlace("White House, Tokyo, Japan", "Tokyo, Japan")).toBeNull();
    });
  });

  it("leaves out a place with that name somewhere else, or with another name", async () => {
    answer([minato], [tower]);
    expect(await locatePlace("Tokyo Tower, Osaka", "")).toBeNull();
    expect(await locatePlace("Tokyo, Minato", "")).toBeNull();
  });
});
