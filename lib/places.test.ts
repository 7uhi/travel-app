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

  it("tells a city apart from the state it shares a name with", () => {
    const newYork = { state: "New York", country: "United States", country_code: "us" };
    expect(
      values("new york", [], [
        { ...newYork, result_type: "city", city: "New York" },
        { ...newYork, result_type: "state" },
        { result_type: "city", city: "Québec", state: "Quebec", country: "Canada", country_code: "ca" },
      ]),
    ).toEqual(["New York City", "New York, United States", "Québec City"]);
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

  /** Answers the destination, then what is in its area, then what is anywhere. */
  const answer = (trip: object, nearby: object[], anywhere: object[] = []) =>
    fetchMock.mockImplementation(async (url) => {
      const { pathname, searchParams } = new URL(String(url));
      if (pathname.endsWith("/search")) return Response.json({ results: [trip] });
      return Response.json({ results: searchParams.has("filter") ? nearby : anywhere });
    });
  const osaka = { result_type: "city", country_code: "jp", lat: 34.7, lon: 135.5 };
  const titles = async (text: string, destination = "Osaka, Japan") =>
    (await findPlaces(text, destination)).map((s) => s.title);

  it("offers only places a day trip away when one has that name", async () => {
    answer(
      osaka,
      [{ name: "Nara Park Hotel", category: "accommodation.hotel" }, { name: "Nara Park", city: "Nara" }],
      [{ name: "Nara Park", city: "Lalitpur" }],
    );
    expect((await findPlaces("nara park", "Osaka, Japan")).map((s) => s.value)).toEqual([
      "Nara Park",
      "Nara Park Hotel",
    ]);
    expect(urls()).toHaveLength(2);
    expect(urls()[1].searchParams.get("filter")).toBe("circle:135.5,34.7,100000");
  });

  it("puts a sight above the hotels, shops and car parks named after it", async () => {
    answer(osaka, [
      { name: "Osaka Castle Hotel", category: "accommodation.hotel" },
      { name: "Osaka Castle Parking", category: "parking.cars" },
      { name: "Osaka Castle Park", category: "leisure.park" },
      { name: "Access Map of Osaka Castle" },
      { name: "Ōsaka Castle", category: "tourism.sights.castle" },
    ]);
    expect(await titles("osaka castle")).toEqual([
      "Ōsaka Castle",
      "Osaka Castle Park",
      "Osaka Castle Hotel",
      "Osaka Castle Parking",
    ]);
    const types = (await findPlaces("osaka castle", "Osaka, Japan")).map((s) => s.type);
    expect(types).toEqual(["HISTORY", "NATURE", undefined, undefined]);
    // Half typed, the sight still comes before what is named after it.
    expect((await titles("osaka cas")).slice(0, 2)).toEqual(["Ōsaka Castle", "Osaka Castle Park"]);
  });

  it("looks further when nothing nearby has that name, and keeps the closest", async () => {
    answer(
      osaka,
      [{ name: "Narita Street" }, { name: "Narita Shop" }, { name: "Narita House" }],
      [{ name: "Narita Airport" }, { name: "Tamaraw Falls" }],
    );
    expect(await titles("narita airport")).toEqual([
      "Narita Street",
      "Narita Shop",
      "Narita Airport",
      "Narita House",
    ]);
    expect(await findPlaces("narita airport", "Osaka, Japan", undefined, () => false)).toHaveLength(3);
  });

  /** Answers each search by its text, for a trip to Osaka. */
  const answerByText = (results: Record<string, object[]>) =>
    fetchMock.mockImplementation(async (url) => {
      const { pathname, searchParams } = new URL(String(url));
      if (pathname.endsWith("/search")) return Response.json({ results: [{ ...osaka, country: "Japan" }] });
      return Response.json({ results: results[searchParams.get("text") ?? ""] ?? [] });
    });

  it("asks again with the country when a famous place could be missing", async () => {
    const hotel = { name: "Nara Park Hotel", category: "accommodation.hotel", lat: 34.684, lon: 135.77 };
    const park = { name: "Nara Park", address_line2: "Nara", lat: 34.683, lon: 135.854 };
    answerByText({
      "nara park": [hotel],
      "nara park, Japan": [park, { ...hotel, address_line2: "Nara, NR" }, { ...park, address_line2: "Nara, NR" }],
    });
    expect(await titles("nara park")).toEqual(["Nara Park", "Nara Park Hotel"]);
    expect(urls()).toHaveLength(3);
    const cheap = await findPlaces("nara park", "Osaka, Japan", undefined, () => false);
    expect(cheap.map((s) => s.title)).toEqual(["Nara Park Hotel"]);
  });

  it("finds a station by asking with the country, even when the first answer is full", async () => {
    const other = (name: string) => ({ name, lat: 34.98, lon: 135.75 });
    answerByText({
      "kyoto station": ["Kyoto Freight Station", "Kyoto Bus Station", "Old Kyoto Station", "Kyoto Fire Station"].map(other),
      "kyoto station, Japan": [other("Kyoto Fire Station"), other("Kyoto Station")],
    });
    expect((await titles("kyoto station"))[0]).toBe("Kyoto Station");
  });

  it("covers the whole country when the trip goes to one", async () => {
    answer({ ...osaka, result_type: "country", country: "Japan" }, [{ name: "Nara Park" }]);
    expect(await titles("nara park", "Japan")).toEqual(["Nara Park"]);
    const filters = urls().slice(1).map((url) => url.searchParams.get("filter"));
    expect(filters).toEqual(["countrycode:jp", "countrycode:jp"]);
  });

  it("looks around a region's middle and across its country, the closest first", async () => {
    const newYork = { result_type: "state", country: "United States", country_code: "us", lat: 40.71, lon: -74 };
    const park = (address_line2: string, lat: number, lon: number) => ({ name: "Central Park", address_line2, lat, lon });
    answer(newYork, [park("Buffalo", 42.9, -78.8), park("New York", 40.78, -73.97)]);
    const found = await findPlaces("central park", "New York, New York");
    expect(found.map((s) => s.detail)).toEqual(["New York", "Buffalo"]);
    const filters = urls().slice(1).map((url) => url.searchParams.get("filter"));
    expect(filters).toEqual(["circle:-74,40.71,100000", "countrycode:us"]);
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
