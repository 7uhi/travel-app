import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getTripMap, locateTripPlaces } from "@/actions/trip-map";
import { addActivityToDay, updateActivity } from "@/actions/trip";
import { addIdea, promoteIdea } from "@/actions/activity-ideas";
import { addBooking } from "@/actions/bookings";
import { prisma } from "@/lib/prisma";
import { USER_DAILY_LOOKUPS, takeLookup } from "@/lib/places";

import { seedTripWithRoles } from "./factories";
import { actAs } from "./helpers";

const fetchMock = vi.fn<typeof fetch>();
const queries = () =>
  fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("text"));

beforeEach(() => {
  vi.stubEnv("GEOAPIFY_API_KEY", "key");
  vi.stubGlobal("fetch", fetchMock.mockReset());
  fetchMock.mockImplementation(async (url) => {
    const text = new URL(String(url)).searchParams.get("text")!;
    if (text.startsWith("Nowhere")) return Response.json({ results: [] });
    if (text.startsWith("Vague")) {
      const rank = { confidence: 0.5, match_type: "match_by_city_or_disrict" };
      return Response.json({ results: [{ lat: 38.7, lon: -9.1, rank }] });
    }
    const rank = { confidence: 1, match_type: "full_match" };
    return Response.json({ results: [{ lat: 38.69, lon: -9.21, rank }] });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function seed(...locations: string[]) {
  const roles = await seedTripWithRoles();
  const tripDay = await prisma.tripDay.findFirstOrThrow({
    where: { tripId: roles.trip.id },
    orderBy: { date: "asc" },
  });
  for (const locationName of locations) {
    await prisma.activity.create({
      data: { title: `At ${locationName}`, locationName, tripDayId: tripDay.id },
    });
  }
  return roles;
}

describe("the trip map", () => {
  it("is for members only, and any member can fill it in", async () => {
    const { trip, outsider, viewer } = await seed("Belém Tower");
    actAs(null);
    expect(await getTripMap(trip.id)).toMatchObject({ success: false });
    expect(await locateTripPlaces(trip.id)).toMatchObject({ success: false });
    actAs(outsider.id);
    expect(await getTripMap(trip.id)).toEqual({ success: false, error: "Trip not found." });
    expect(await locateTripPlaces(trip.id)).toEqual({ success: false, error: "Trip not found." });
    expect(fetchMock).not.toHaveBeenCalled();
    actAs(viewer.id);
    expect(await getTripMap(trip.id)).toMatchObject({
      data: { waiting: 1, places: [{ position: null }] },
    });
    expect(await locateTripPlaces(trip.id)).toMatchObject({
      data: { waiting: 0, places: [{ title: "At Belém Tower", position: [-9.21, 38.69] }] },
    });
  });

  it("remembers what it found and what it didn't", async () => {
    const { trip, viewer } = await seed("Belém Tower", "Nowhere", "Vague spot", "Belém Tower");
    actAs(viewer.id);
    await locateTripPlaces(trip.id);
    const result = await locateTripPlaces(trip.id);
    const positions = result.success && result.data.places.map((place) => place.position);
    expect(positions).toEqual([[-9.21, 38.69], null, null, [-9.21, 38.69]]);
    expect(queries().filter((text) => text!.startsWith("Belém"))).toHaveLength(1);

    fetchMock.mockClear();
    expect(await locateTripPlaces(trip.id)).toMatchObject({ data: { waiting: 0 } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("looks up a few at a time", async () => {
    const { trip, owner } = await seed("A st", "B st", "C st", "D st", "E st");
    actAs(owner.id);
    expect(await locateTripPlaces(trip.id)).toMatchObject({ data: { waiting: 3 } });
    expect(await locateTripPlaces(trip.id)).toMatchObject({ data: { waiting: 1 } });
    expect(await locateTripPlaces(trip.id)).toMatchObject({ data: { waiting: 0 } });
  });

  it("keeps private bookings to their owner", async () => {
    const { trip, owner, viewer } = await seed();
    await prisma.booking.create({
      data: {
        tripId: trip.id,
        type: "STAY",
        title: "Surprise hotel",
        locationName: "Secret street",
        ownerId: viewer.id,
      },
    });
    actAs(owner.id);
    expect(await getTripMap(trip.id)).toMatchObject({ data: { places: [], waiting: 0 } });
    await locateTripPlaces(trip.id);
    expect(queries()).toEqual([]);
    actAs(viewer.id);
    expect(await locateTripPlaces(trip.id)).toMatchObject({
      data: { places: [{ title: "Surprise hotel", position: [-9.21, 38.69] }] },
    });
  });

  it("keeps the spot of a place picked from the suggestions until its text changes", async () => {
    const { trip, owner } = await seed();
    actAs(owner.id);
    const { id: dayId } = await prisma.tripDay.findFirstOrThrow({ where: { tripId: trip.id } });
    const place = {
      locationName: "Washington Monument",
      locationSpot: [-77.0353, 38.8895] as [number, number],
    };
    const added = await addActivityToDay(dayId, { title: "Monument", ...place });
    const idea = await addIdea(trip.id, { title: "Idea", ...place });
    await addBooking(trip.id, { type: "STAY", title: "Hotel", isPrivate: false, ...place });
    if (!added.success || !idea.success) throw new Error("not added");
    expect(await promoteIdea(idea.data.id, dayId, { title: "Idea" })).toMatchObject({ success: true });

    await prisma.trip.update({ where: { id: trip.id }, data: { destination: "Oslo, Norway" } });
    const picked = { position: [-77.0353, 38.8895] };
    expect(await locateTripPlaces(trip.id)).toMatchObject({
      data: { waiting: 0, places: [picked, picked, picked] },
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const edit = { title: "Renamed", locationName: "Washington Monument" };
    await updateActivity(added.data.id, edit);
    expect(await getTripMap(trip.id)).toMatchObject({ data: { waiting: 0 } });
    await updateActivity(added.data.id, { ...edit, locationName: "Somewhere else" });
    expect(await getTripMap(trip.id)).toMatchObject({ data: { waiting: 1 } });

    for (const locationSpot of [[200, 0], [0, 91], ["1", 2], [1]]) {
      const bad = { title: "Bad", ...place, locationSpot: locationSpot as [number, number] };
      expect(await addActivityToDay(dayId, bad)).toMatchObject({ success: false });
    }
  });

  it("stops at the daily limit, without a key, and when Geoapify fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { trip, owner, viewer } = await seed("Belém Tower");
    actAs(owner.id);
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    expect(await locateTripPlaces(trip.id)).toMatchObject({ success: false });
    expect(await getTripMap(trip.id)).toMatchObject({ data: { waiting: 1 } });

    takeLookup(viewer.id, USER_DAILY_LOOKUPS);
    actAs(viewer.id);
    fetchMock.mockClear();
    expect(await locateTripPlaces(trip.id)).toMatchObject({ success: false });
    vi.stubEnv("GEOAPIFY_API_KEY", "");
    actAs(owner.id);
    expect(await locateTripPlaces(trip.id)).toMatchObject({ success: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
