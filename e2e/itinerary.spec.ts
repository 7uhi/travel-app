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
  await page.getByRole("button", { name: /^Add to / }).first().click();
  const dialog = page.getByRole("dialog");

  await expect(dialog.getByText("€", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/optional|latitude|longitude/i)).toHaveCount(0);
  await dialog.getByLabel("Title").fill("Port tasting");
  await dialog.getByLabel("Cost").fill("12.50");
  await dialog.getByRole("button", { name: "Add activity" }).click();

  await expect(page.getByText("Port tasting")).toBeVisible();
  await expect(page.getByText("€12.50").first()).toBeVisible();
});

test("a phone shows one day at a time, a computer all of them", async ({
  page,
  db,
  signIn,
  isMobile,
}) => {
  const owner = await createUser(db, "Dora Days");
  const day = (n: number, title: string) => {
    const date = new Date(Date.UTC(2030, 5, n));
    return { date, activities: { create: { title } } };
  };
  const trip = await db.trip.create({
    data: {
      title: "Two days",
      startDate: new Date("2030-06-01T00:00:00.000Z"),
      endDate: new Date("2030-06-02T00:00:00.000Z"),
      days: { create: [day(1, "Tram 28"), day(2, "Belém Tower")] },
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);

  await expect(page.getByText("Tram 28")).toBeVisible();
  await expect(page.getByText("Belém Tower")).toBeVisible({ visible: !isMobile });
  if (!isMobile) return;

  const sunday = page.getByRole("button", { name: "Sunday, Jun 2", exact: true });
  await sunday.click();
  await expect(sunday).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Belém Tower")).toBeVisible();
  await expect(page.getByText("Tram 28")).toBeHidden();
});

test("an activity can move to another day and keeps its time", async ({ page, db, signIn }) => {
  const owner = await createUser(db, "Mo Mover");
  const first = new Date("2030-06-01T00:00:00.000Z");
  const second = new Date("2030-06-02T00:00:00.000Z");
  const time = new Date("2030-06-01T09:40:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Movable feast",
      startDate: first,
      endDate: second,
      days: { create: [{ date: first, activities: { create: { title: "Tram 28", time } } }, { date: second }] },
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
    include: { days: { orderBy: { date: "asc" } } },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole("button", { name: "Edit Tram 28" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Day")).toHaveValue(trip.days[0].id);
  await dialog.getByLabel("Day").selectOption({ label: "Sun, Jun 2" });
  await dialog.getByRole("button", { name: "Save changes" }).click();

  // On a phone this also means the plan followed it to Sunday.
  await expect(dialog).toBeHidden();
  const sunday = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: /Sunday/ }) });
  await expect(sunday.getByText("Tram 28")).toBeVisible();
  const moved = await db.activity.findFirstOrThrow({ where: { title: "Tram 28", tripDay: { tripId: trip.id } } });
  expect(moved.tripDayId).toBe(trip.days[1].id);
  expect(moved.time?.toISOString()).toBe("2030-06-02T09:40:00.000Z");
});

test("days can be closed on a computer, and stay closed", async ({ page, db, signIn, isMobile }) => {
  const owner = await createUser(db, "Tidy Owner");
  const day = (n: number) => new Date(`2030-06-0${n}T00:00:00.000Z`);
  const trip = await db.trip.create({
    data: {
      title: "Porto weekend",
      startDate: day(1),
      endDate: day(3),
      members: { create: { userId: owner.id, role: "OWNER" } },
      days: {
        create: [
          { date: day(1), activities: { create: { title: "Tram 28", locationName: "Martim Moniz" } } },
          { date: day(2), activities: { create: { title: "Port tasting", locationName: "Gaia" } } },
          { date: day(3) },
        ],
      },
    },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);

  const place = page.getByRole("link", { name: /Martim Moniz/ });
  const otherPlace = page.getByRole("link", { name: /Gaia/ });
  const toggles = page.getByRole("button", { name: /^Details for / });
  await expect(place).toBeVisible();
  if (isMobile) {
    // A phone shows a single day already.
    await expect(toggles).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Close all days" })).toHaveCount(0);
    return;
  }

  // Monday has nothing to close.
  await expect(toggles).toHaveCount(2);
  const toggle = page.getByRole("button", { name: "Details for Saturday, Jun 1" });
  await toggle.click();
  await expect(place).toBeHidden();
  await expect(page.getByText("Tram 28").filter({ visible: true })).toHaveCount(1);

  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(place).toBeHidden();
  await expect(otherPlace).toBeVisible();

  // With one still open, the button closes the rest.
  await page.getByRole("button", { name: "Close all days" }).click();
  await expect(otherPlace).toBeHidden();
  await expect(place).toBeHidden();
  await page.getByRole("button", { name: "Open all days" }).click();
  await expect(place).toBeVisible();
  await expect(otherPlace).toBeVisible();
});
