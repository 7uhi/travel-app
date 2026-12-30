import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findExchangeRate } from "./exchange-rates";

describe("findExchangeRate", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const now = new Date("2030-06-10T12:00:00Z");
  const asked = () => new URL(String(fetchMock.mock.calls[0][0])).searchParams;

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock.mockReset());
    fetchMock.mockImplementation(async () =>
      Response.json([{ date: "2030-06-07", base: "JPY", quote: "USD", rate: 0.0062 }]),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a past day's rate", async () => {
    expect(await findExchangeRate("JPY", "USD", "2030-06-08", now)).toEqual({
      rate: 0.0062,
      day: "2030-06-07",
    });
    expect(Object.fromEntries(asked())).toEqual({ base: "JPY", quotes: "USD", date: "2030-06-08" });
  });

  it.each(["2030-06-10", "2031-01-01"])("takes the latest rate for %s", async (day) => {
    await findExchangeRate("JPY", "USD", day, now);
    expect(asked().has("date")).toBe(false);
  });

  it("fails when there is no rate", async () => {
    fetchMock.mockResolvedValueOnce(Response.json([]));
    await expect(findExchangeRate("JPY", "USD", "1951-01-01", now)).rejects.toThrow("no JPY to USD");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(findExchangeRate("JPY", "USD", "2030-06-08", now)).rejects.toThrow("503");
  });
});
