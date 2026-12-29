import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/places/route";
import { takeLookup } from "@/lib/places";

import { seedUser } from "./factories";
import { actAs } from "./helpers";

const fetchMock = vi.fn<typeof fetch>();

const ask = (body: unknown) =>
  POST(
    new Request("http://localhost:3000/api/places", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("GEOAPIFY_API_KEY", "key");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("place suggestions", () => {
  it("answers a signed-in person", async () => {
    actAs((await seedUser()).id);
    fetchMock.mockResolvedValue(Response.json({ results: [{ name: "Louvre", city: "Paris" }] }));

    const response = await ask({ text: "louv", destination: null });

    expect(response.status).toBe(200);
    expect((await response.json()).suggestions).toEqual([
      { value: "Louvre, Paris", title: "Louvre", detail: "" },
    ]);
  });

  it("searches countries and areas for a destination", async () => {
    actAs((await seedUser()).id);
    fetchMock.mockImplementation(async (url) =>
      Response.json({
        results: String(url).includes("type=country")
          ? [{ result_type: "country", country: "Japan" }]
          : [{ result_type: "city", city: "Japantown", country: "Nowhere" }],
      }),
    );

    const response = await ask({ kind: "destination", text: "japa" });

    const { suggestions } = await response.json();
    expect(suggestions.map((s: { value: string }) => s.value)).toEqual([
      "Japan",
      "Japantown, Nowhere",
    ]);
  });

  it("spends no lookup on signed-out callers, short text, or bad input", async () => {
    expect((await ask({ text: "louvre" })).status).toBe(401);
    actAs((await seedUser()).id);
    for (const body of [{ text: " lo " }, { text: 42 }, null]) {
      expect(await (await ask(body)).json()).toEqual({ suggestions: [] });
    }
    vi.stubEnv("GEOAPIFY_API_KEY", "");
    expect((await ask({ text: "louvre" })).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops one person at their daily share", async () => {
    const user = await seedUser();
    actAs(user.id);
    while (takeLookup(user.id));
    expect((await ask({ text: "louvre" })).status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 502 when Geoapify fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    actAs((await seedUser()).id);
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    expect((await ask({ text: "louvre" })).status).toBe(502);
  });
});
