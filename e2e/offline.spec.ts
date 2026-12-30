import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test.use({ serviceWorkers: "allow" });

/** Waits until the offline page and this trip are saved, which happens in the background. */
async function saved(page: Page, tripId: string) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await expect
    .poll(() =>
      page.evaluate(async (id) => Boolean(await caches.match(`/api/trips/${id}/saved`)), tripId),
    )
    .toBe(true);
}

test("a trip that was opened can be read without internet until signing out", async ({
  page,
  context,
  db,
  signIn,
}) => {
  const owner = await createUser(db, "Olive Offline");
  const date = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Porto by plane",
      destination: "Porto, Portugal",
      startDate: date,
      endDate: date,
      days: { create: { date, activities: { create: { title: "Port tasting", cost: 20 } } } },
      members: { create: { userId: owner.id, role: "OWNER" } },
      bookings: {
        create: {
          type: "STAY",
          title: "Casa Azul",
          confirmationCode: "AZUL42",
          startDate: date,
          ownerId: owner.id,
          createdById: owner.id,
        },
      },
    },
  });
  const never = await db.trip.create({
    data: { title: "Never opened", members: { create: { userId: owner.id, role: "OWNER" } } },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await saved(page, trip.id);

  // Losing the connection with the app open, then going to another page.
  await context.setOffline(true);
  await page
    .getByRole("navigation", { name: "Trip sections" })
    .getByRole("link", { name: "Bookings" })
    .click();
  await expect(page.getByText("No internet")).toBeVisible();
  await expect(page.getByText("AZUL42")).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Edit|Add)/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Plan" }).click();
  await expect(page.getByText("Port tasting")).toBeVisible();

  // Opening the app without a connection.
  await page.goto("/?source=pwa");
  await expect(page.getByRole("heading", { name: "Saved trips" })).toBeVisible();
  await page.getByRole("link", { name: /Porto by plane/ }).click();
  await expect(page).toHaveURL(`/trips/${trip.id}`);
  await expect(page.getByText("Port tasting")).toBeVisible();
  await page.goto(`/trips/${never.id}`);
  await expect(page.getByRole("link", { name: /Porto by plane/ })).toBeVisible();

  // Back online, the same address is the real page again.
  await page.goto(`/trips/${trip.id}`);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: /^Add to / }).first()).toBeVisible();

  // Redirects still work with the worker in between.
  await page.goto("/?source=pwa");
  await expect(page).toHaveURL("/trips");

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await context.setOffline(true);
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText("No trips are saved on this device yet.")).toBeVisible();
  await expect(page.getByText("Porto by plane")).toHaveCount(0);
});

test("a change is saved too, and a trip that's gone is dropped", async ({ page, db, signIn }) => {
  const owner = await createUser(db, "Greta Gone");
  const date = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Short lived",
      startDate: date,
      endDate: date,
      days: { create: { date } },
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await saved(page, trip.id);
  const copy = () =>
    page.evaluate(async (id) => {
      const response = await caches.match(`/api/trips/${id}/saved`);
      return response ? response.text() : "none";
    }, trip.id);

  await page.getByRole("button", { name: /^Add to / }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Late addition");
  await dialog.getByRole("button", { name: "Add activity" }).click();
  await expect.poll(copy).toContain("Late addition");

  await db.trip.delete({ where: { id: trip.id } });
  await page.goto("/trips");
  await expect.poll(copy).toBe("none");
});
