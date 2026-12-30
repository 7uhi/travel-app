import { describe, expect, it } from "vitest";

import { GET } from "@/app/api/trips/[id]/saved/route";
import { prisma } from "@/lib/prisma";

import { seedActivity, seedTripWithRoles } from "./factories";
import { actAs } from "./helpers";

const save = (id: string) =>
  GET(new Request("http://localhost"), { params: Promise.resolve({ id }) });

describe("the copy of a trip a browser keeps", () => {
  it("has the plan and the bookings this person can see, and nobody's email", async () => {
    const { trip, owner, viewer } = await seedTripWithRoles();
    await seedActivity(trip.days[0].id);
    const booking = (title: string, ownerId: string | null) => ({
      tripId: trip.id,
      type: "OTHER" as const,
      title,
      ownerId,
      createdById: owner.id,
    });
    await prisma.booking.createMany({
      data: [booking("Shared", null), booking("Owner's own", owner.id)],
    });
    actAs(viewer.id);

    const response = await save(trip.id);

    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const text = await response.text();
    const saved = JSON.parse(text);
    expect(saved).toMatchObject({ id: trip.id, userId: viewer.id, title: trip.title });
    expect(saved.days[0].activities).toHaveLength(1);
    expect(saved.bookings.map((b: { title: string }) => b.title)).toEqual(["Shared"]);
    expect(text).not.toContain(owner.email);
  });

  it("tells a trip that's gone from being signed out", async () => {
    const { trip, outsider } = await seedTripWithRoles();
    expect((await save(trip.id)).status).toBe(401);
    actAs(outsider.id);
    expect((await save(trip.id)).status).toBe(404);
  });
});
