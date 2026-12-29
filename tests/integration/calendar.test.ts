import { describe, expect, it } from "vitest";

import { GET } from "@/app/trips/[id]/calendar/route";
import { prisma } from "@/lib/prisma";

import { seedPollTrip, seedTripWithRoles, seedUser } from "./factories";
import { actAs } from "./helpers";

const download = (id: string) =>
  GET(new Request(`http://localhost:3000/trips/${id}/calendar`), {
    params: Promise.resolve({ id }),
  });

describe("the trip's calendar download", () => {
  it.each(["owner", "editor", "viewer"] as const)("gives the %s the file", async (role) => {
    const seed = await seedTripWithRoles();
    await prisma.activity.create({
      data: {
        tripDayId: seed.trip.days[1].id,
        title: "Fado night",
        time: new Date("2030-06-02T21:00:00.000Z"),
      },
    });
    actAs(seed[role].id);

    const response = await download(seed.trip.id);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="[a-z0-9-]+\.ics"$/);
    expect(body).toContain("SUMMARY:Fado night\r\n");
    expect(body).toContain("DTSTART:20300602T210000\r\n");
  });

  it("answers a non-member exactly like a missing trip", async () => {
    const seed = await seedTripWithRoles();
    actAs(seed.outsider.id);

    const [hidden, missing] = await Promise.all([download(seed.trip.id), download("missing")]);

    expect(hidden.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await hidden.text()).toBe(await missing.text());
  });

  it("has nothing to download until the dates are picked", async () => {
    const owner = await seedUser();
    const trip = await seedPollTrip({ ownerId: owner.id });
    actAs(owner.id);

    expect((await download(trip.id)).status).toBe(404);
  });
});
