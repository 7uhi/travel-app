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
  await page.route("**/api/places", async (route) => {
    expect(route.request().postDataJSON().destination).toBe("Lisbon, Portugal");
    await route.fulfill({
      json: {
        suggestions: [
          { value: "Pena Palace, Sintra", title: "Pena Palace", detail: "2710-609 Sintra, Portugal" },
          { value: "Pena Park, Sintra", title: "Pena Park", detail: "Sintra, Portugal" },
          { value: "Pena Chapel, Sintra", title: "Pena Chapel", detail: "Sintra, Portugal" },
          { value: "Pena Gate, Sintra", title: "Pena Gate", detail: "Sintra, Portugal" },
        ],
      },
    });
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}`);
  await page.getByRole("button", { name: "Add activity" }).click();
  const dialog = page.getByRole("dialog");
  const location = dialog.getByLabel("Location");
  const options = dialog.getByRole("option");

  await location.pressSequentially("pen");
  await expect(options).toHaveCount(4);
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

  // The shortest dialog with a location still shows a full list uncut.
  await page.goto(`/trips/${trip.id}/ideas`);
  await page.getByRole("button", { name: "Add idea" }).click();
  await dialog.getByLabel("Location").fill("pena");
  await expect(options.first()).toBeInViewport({ ratio: 1 });
});
