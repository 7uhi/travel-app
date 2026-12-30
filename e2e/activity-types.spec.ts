import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("the form and the plan say who would skip an activity", async ({ page, db, signIn }) => {
  const maya = await createUser(db, "Maya");
  const ken = await createUser(db, "Ken");
  await db.travelProfile.update({
    where: { userId: maya.id },
    data: { interests: { create: { tag: "HISTORY", weight: -2 } } },
  });
  await db.travelProfile.update({
    where: { userId: ken.id },
    data: { interests: { create: { tag: "HISTORY", weight: 2 } } },
  });
  const day = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Osaka weekend",
      destination: "Osaka, Japan",
      startDate: day,
      endDate: day,
      // Added before activities had types.
      days: { create: { date: day, activities: { create: { title: "Shitennoji Temple" } } } },
      members: {
        create: [
          { userId: ken.id, role: "OWNER" },
          { userId: maya.id, role: "VIEWER" },
        ],
      },
    },
  });
  await page.route("**/api/places", (route) =>
    route.fulfill({
      json: {
        suggestions: [
          {
            value: "Osaka-jo, Osaka",
            title: "Osaka-jo",
            detail: "Osaka, Japan",
            position: [135.5259, 34.6873],
            type: "HISTORY",
          },
        ],
      },
    }),
  );
  await signIn(ken);
  await page.goto(`/trips/${trip.id}`);
  const onPlan = page.getByText("Maya would skip historic sites");
  await expect(onPlan).toHaveCount(1);

  await page.getByRole("button", { name: /^Add to / }).first().click();
  const dialog = page.getByRole("dialog");
  const type = dialog.getByLabel("Type");
  const note = dialog.getByRole("status").filter({ hasText: "would skip" });

  // The title gives a guess, which follows the title.
  await dialog.getByLabel("Title").fill("Castle visit");
  await expect(type).toHaveValue("HISTORY");
  await expect(note).toHaveText("Historic sites: Maya would skip this. You love it.");
  await dialog.getByLabel("Title").fill("Morning out");
  await expect(type).toHaveValue("OTHER");
  await expect(note).toHaveCount(0);

  // So does a picked place, and that one is saved.
  await dialog.getByLabel("Location").pressSequentially("osaka");
  await dialog.getByRole("option", { name: "Osaka-jo" }).click();
  await expect(type).toHaveValue("HISTORY");
  await expect(note).toBeVisible();
  await dialog.getByRole("button", { name: "Add activity" }).click();
  await expect(onPlan).toHaveCount(2);

  // A person's own choice wins over the guess.
  await page.getByRole("button", { name: "Edit Shitennoji Temple" }).click();
  await expect(type).toHaveValue("HISTORY");
  await type.selectOption("Something else");
  await expect(note).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(onPlan).toHaveCount(1);
  const saved = await db.activity.findMany({
    where: { tripDay: { tripId: trip.id } },
    orderBy: { title: "asc" },
    select: { title: true, type: true },
  });
  expect(saved).toEqual([
    { title: "Morning out", type: "HISTORY" },
    { title: "Shitennoji Temple", type: "OTHER" },
  ]);

  // Someone who can only look sees their own answer on the plan.
  await signIn(maya);
  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText("You would skip historic sites")).toBeVisible();
});
