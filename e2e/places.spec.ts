import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("the location box suggests places, by keyboard and by pointer", async ({
  page,
  db,
  signIn,
}) => {
  const owner = await createUser(db, "Place Picker");
  const day = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Lisbon weekend",
      destination: "Lisbon, Portugal",
      startDate: day,
      endDate: day,
      days: { create: { date: day } },
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
  });
  let answer = () => {};
  const answering = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/places", async (route) => {
    expect(route.request().postDataJSON().destination).toBe("Lisbon, Portugal");
    await answering;
    await route.fulfill({
      json: {
        suggestions: [
          { value: "Pena Palace, Sintra", title: "Pena Palace", detail: "2710-609 Sintra, Portugal", position: [-9.3906, 38.7876] },
          { value: "Pena Park, Sintra", title: "Pena Park", detail: "Sintra, Portugal" },
          { value: "Pena Chapel, Sintra", title: "Pena Chapel", detail: "Sintra, Portugal" },
          { value: "Pena Gate, Sintra", title: "Pena Gate", detail: "Sintra, Portugal" },
        ],
      },
    });
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole("button", { name: /^Add to / }).first().click();
  const dialog = page.getByRole("dialog");
  const location = dialog.getByLabel("Location");
  const options = dialog.getByRole("listbox", { name: "Suggested places" }).getByRole("option");

  await location.pressSequentially("pen");
  await expect(dialog.getByText("Searching…")).toBeAttached();
  answer();
  await expect(options).toHaveCount(4);
  await expect(dialog.getByText("Searching…")).toHaveCount(0);
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("link", { name: "Geoapify" })).toBeVisible();

  // Escape closes the list and leaves the dialog and the typed text alone.
  await location.press("Escape");
  await expect(options).toHaveCount(0);
  await expect(location).toHaveValue("pen");

  await location.press("a");
  await expect(options).toHaveCount(4);
  await location.press("ArrowDown");
  await location.press("ArrowDown");
  await location.press("Enter");
  await expect(location).toHaveValue("Pena Park, Sintra");
  await expect(options).toHaveCount(0);

  await location.fill("pena");
  await options.first().click();
  await expect(location).toHaveValue("Pena Palace, Sintra");

  await dialog.getByLabel("Title").fill("Palace visit");
  await dialog.getByRole("button", { name: "Add activity" }).click();
  await expect(page.getByRole("link", { name: /Pena Palace, Sintra/ })).toBeVisible();
  // The map gets the very place that was picked.
  const activity = await db.activity.findFirstOrThrow({ where: { title: "Palace visit" } });
  expect([activity.longitude, activity.latitude]).toEqual([-9.3906, 38.7876]);

  // The idea dialog shows a full list uncut too.
  await page.goto(`/trips/${trip.id}/ideas`);
  await page.getByRole("button", { name: "Add idea" }).click();
  await dialog.getByLabel("Location").fill("pena");
  await expect(options.first()).toBeInViewport({ ratio: 1 });
});

test("a new trip's destination suggests places and opens the trip with the pick", async ({
  page,
  db,
  signIn,
}) => {
  const owner = await createUser(db, "Destination Picker");
  await page.route("**/api/places", async (route) => {
    expect(route.request().postDataJSON().kind).toBe("destination");
    await route.fulfill({
      json: {
        suggestions: [
          { value: "Portugal", title: "Portugal", detail: "" },
          { value: "Porto, Portugal", title: "Porto", detail: "Portugal" },
          { value: "Portland, Oregon", title: "Portland", detail: "Oregon, United States" },
          { value: "Portland, Maine", title: "Portland", detail: "Maine, United States" },
        ],
      },
    });
  });
  await signIn(owner);
  await page.goto("/trips");
  await page.getByRole("button", { name: "New trip" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Trip name").fill("Port weekend");
  await dialog.getByLabel("Destination").fill("port");
  const options = dialog.getByRole("listbox", { name: "Suggested places" }).getByRole("option");
  await expect(options).toHaveCount(4);
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await expect(options.last()).toBeInViewport({ ratio: 1 });
  await options.nth(1).click();
  await expect(dialog.getByLabel("Destination")).toHaveValue("Porto, Portugal");

  await dialog.getByLabel("Start date").fill("2030-06-01");
  await dialog.getByLabel("End date").fill("2030-06-02");
  await dialog.getByRole("button", { name: "Create trip" }).click();
  await page.waitForURL(/\/trips\/.+/);
  await expect(page.getByText("Porto, Portugal").first()).toBeVisible();
});

test("with a phone's keyboard up, the suggestions open under the box and above the keyboard", async ({
  page,
  db,
  signIn,
}) => {
  await page.setViewportSize({ width: 402, height: 780 });
  // An iPhone's keyboard covers the page without resizing it: only the visual viewport shrinks.
  const visible = 420;
  await page.addInitScript((height) => {
    Object.defineProperty(VisualViewport.prototype, "height", { get: () => height });
  }, visible);
  const owner = await createUser(db, "Phone Typist");
  const day = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Tokyo weekend",
      destination: "Tokyo, Japan",
      startDate: day,
      endDate: day,
      days: { create: { date: day } },
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
  });
  await page.route("**/api/places", (route) =>
    route.fulfill({
      json: {
        suggestions: ["Asakusa", "Asakusa Street", "Asakusa Rockza", "Asakusa Hanayashiki"].map(
          (title) => ({ value: title, title, detail: "Taito, Japan" }),
        ),
      },
    }),
  );
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole("button", { name: /^Add to / }).first().click();
  const dialog = page.getByRole("dialog");
  const location = dialog.getByLabel("Location");
  await location.fill("asak");
  const options = dialog.getByRole("listbox", { name: "Suggested places" }).getByRole("option");
  const credit = dialog.getByRole("link", { name: "Geoapify" });
  await expect(credit).toBeVisible();

  const box = (await location.boundingBox())!;
  const first = (await options.first().boundingBox())!;
  const last = (await credit.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(first.y).toBeGreaterThanOrEqual(box.y + box.height);
  expect(first.y - (box.y + box.height)).toBeLessThan(20);
  expect(last.y + last.height).toBeLessThanOrEqual(visible);

  await options.nth(1).click();
  await expect(location).toHaveValue("Asakusa Street");
  await expect(options).toHaveCount(0);
});
