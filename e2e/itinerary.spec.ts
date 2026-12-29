import { readFile } from "node:fs/promises";

import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("a viewer can open a place in Maps and download the trip's calendar", async ({
  page,
  db,
  signIn,
}) => {
  const viewer = await createUser(db, "Cal Viewer");
  const owner = await createUser(db, "Olga Owner");
  const day = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Lisbon by tram",
      destination: "Lisbon, Portugal",
      startDate: day,
      endDate: day,
      days: {
        create: {
          date: day,
          activities: {
            create: {
              title: "Tram 28",
              time: new Date("2030-06-01T09:40:00.000Z"),
              locationName: "Martim Moniz",
            },
          },
        },
      },
      members: {
        create: [
          { userId: owner.id, role: "OWNER" },
          { userId: viewer.id, role: "VIEWER" },
        ],
      },
    },
  });
  await signIn(viewer);
  await page.goto(`/trips/${trip.id}`);

  const place = page.getByRole("link", { name: /Martim Moniz/ });
  await expect(place).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=Martim+Moniz%2C+Lisbon%2C+Portugal",
  );

  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Add to calendar" }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toBe("lisbon-by-tram.ics");
  const ics = await readFile(await download.path(), "utf8");
  expect(ics).toContain("SUMMARY:Tram 28\r\n");
  expect(ics).toContain("DTSTART:20300601T094000\r\n");
});

test("signed-out visitors can't download a calendar", async ({ page }) => {
  await page.goto("/trips/e2e-trip/calendar");

  await expect(page).toHaveURL(/\/signin\?callbackUrl=/);
});

test("an activity needs only a title, and its cost shows the trip's currency", async ({
  page,
  db,
  signIn,
}) => {
  const owner = await createUser(db, "Euro Owner");
  const day = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Porto weekend",
      destination: "Porto, Portugal",
      currency: "EUR",
      startDate: day,
      endDate: day,
      days: { create: { date: day } },
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole("button", { name: "Add activity" }).click();
  const dialog = page.getByRole("dialog");

  await expect(dialog.getByText("€", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/optional|latitude|longitude/i)).toHaveCount(0);
  await dialog.getByLabel("Title").fill("Port tasting");
  await dialog.getByLabel("Cost").fill("12.50");
  await dialog.getByRole("button", { name: "Add activity" }).click();

  await expect(page.getByText("Port tasting")).toBeVisible();
  await expect(page.getByText("€12.50").first()).toBeVisible();
});
