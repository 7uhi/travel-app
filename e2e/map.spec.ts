import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { createUser } from "./seed";

const day = (n: number) => new Date(`2030-06-0${n}T00:00:00.000Z`);

test("the map finds the plan's places, by day, and says what it couldn't find", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const owner = await createUser(db, "Map Reader");
  const trip = await db.trip.create({
    data: {
      title: "Lisbon by map",
      destination: "Lisbon, Portugal",
      startDate: day(1),
      endDate: day(2),
      members: { create: { userId: owner.id, role: "OWNER" } },
      days: {
        create: [
          {
            date: day(1),
            activities: {
              create: [
                { title: "Breakfast" },
                {
                  title: "Belém Tower visit",
                  locationName: "Belém Tower",
                  time: new Date("2030-06-01T10:00:00.000Z"),
                },
              ],
            },
          },
          {
            date: day(2),
            activities: {
              create: [
                { title: "Palace tour", locationName: "Pena Palace, Sintra" },
                { title: "Dinner", locationName: "Grandma's kitchen" },
              ],
            },
          },
        ],
      },
      bookings: {
        create: {
          type: "STAY",
          title: "Casa Azul",
          locationName: "Casa Azul, Lisbon",
          startDate: day(1),
          endDate: day(2),
          createdById: owner.id,
        },
      },
    },
  });
  const shoot = async (target: Page, name: string) => {
    const path = testInfo.outputPath(`${name}.png`);
    await target.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  };
  const policyErrors: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) policyErrors.push(message.text());
  });

  // The map can do without its icons.
  await page.route("**/no-such-icons*", (route) => route.abort());
  await page.route("https://tiles.openfreemap.org/styles/*", (route) =>
    route.fulfill({
      json: {
        version: 8,
        sprite: "https://tiles.openfreemap.org/no-such-icons",
        sources: {},
        layers: [{ id: "land", type: "background", paint: { "background-color": "#e8e8e8" } }],
      },
    }),
  );

  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole("navigation", { name: "Plan view" }).getByRole("link", { name: "Map" }).click();
  await page.waitForURL(/\/map$/);

  const pin = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(pin("Sat 1: Belém Tower visit")).toHaveText("Sat 1");
  await expect(pin("Sun 2: Palace tour")).toHaveText("Sun 2");
  await expect(pin("Casa Azul")).toBeVisible();
  const missing = page.locator("section", { hasText: "Not on the map" });
  await expect(missing.getByText("Dinner")).toBeVisible();
  await expect(missing.getByRole("listitem")).toHaveCount(1);
  await page.waitForTimeout(process.env.E2E_REAL_MAP ? 6000 : 700);
  await shoot(page, "map-all");

  // The map fills its frame.
  const sizes = await page.locator(".maplibregl-map").evaluate((frame) => {
    const canvas = frame.querySelector("canvas")!;
    return { canvas: [canvas.clientWidth, canvas.clientHeight], frame: [frame.clientWidth, frame.clientHeight] };
  });
  expect(sizes.canvas).toEqual(sizes.frame);

  await pin("Sat 1: Belém Tower visit").click();
  await expect(page.getByText("Saturday, Jun 1, 10:00")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Belém Tower/ })).toHaveAttribute(
    "href",
    /google\.com\/maps/,
  );
  await shoot(page, "map-place");
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: "Sun 2", exact: true }).click();
  await expect(page.getByRole("button", { name: /Belém Tower visit/ })).toHaveCount(0);
  await expect(pin("Palace tour")).toHaveText("1");
  await expect(pin("Casa Azul")).toBeVisible();
  await page.waitForTimeout(process.env.E2E_REAL_MAP ? 6000 : 700);
  await shoot(page, "map-day");

  // Found places are remembered, so the next visit has them right away.
  const activity = await db.activity.findFirstOrThrow({ where: { title: "Palace tour" } });
  expect([activity.latitude, activity.longitude]).toEqual([38.7876, -9.3906]);
  await page.reload();
  await expect(pin("Sun 2: Palace tour")).toBeVisible();
  expect(policyErrors).toEqual([]);
});

test("places are still listed when the map can't load", async ({ page, db, signIn }) => {
  const owner = await createUser(db, "Offline Reader");
  const trip = await db.trip.create({
    data: {
      title: "No map here",
      startDate: day(1),
      endDate: day(1),
      members: { create: { userId: owner.id, role: "OWNER" } },
      days: {
        create: {
          date: day(1),
          activities: { create: { title: "Palace tour", locationName: "Pena Palace, Sintra" } },
        },
      },
    },
  });
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await signIn(owner);
  await page.goto(`/trips/${trip.id}/map`);
  await expect(page.getByText("The map couldn't load.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Pena Palace, Sintra/ })).toBeVisible();
});
