import { expect, test } from "./fixtures";
import { createUser } from "./seed";
import { INTEREST_LABELS } from "../lib/preference-questions";

/** Each test seeds its own users and trips, so projects and retries never share data. */

test("a blank profile is invited to set up, with the first question open", async ({
  page,
  db,
  signIn,
}) => {
  // createUser saves an empty profile row: answered "nothing" rather than never asked.
  const user = await createUser(db, "Bea Blank");
  await signIn(user);

  await page.goto("/profile");
  await expect(page.getByText("Set up your travel profile")).toBeVisible();
  await page.getByRole("link", { name: "Answer a few questions" }).click();

  await expect(page.getByRole("heading", { name: "Travel profile" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pace/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await page.getByRole("radio", { name: "Relaxed" }).check();
  await page.getByRole("button", { name: /^Budget/ }).click();
  await page.getByRole("radio", { name: "Luxury" }).check();
  await page.getByLabel("Dietary needs").fill("Vegetarian, no peanuts");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("link", { name: /Pace.*Relaxed/ })).toBeVisible();
  const saved = await db.travelProfile.findUniqueOrThrow({
    where: { userId: user.id },
  });
  expect(saved).toMatchObject({
    pace: "RELAXED",
    budgetTier: "LUXURY",
    dayRhythm: null,
    dietaryNotes: "Vegetarian, no peanuts",
  });
});

test("one answer can be changed straight from the profile card", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const user = await createUser(db, "Pat Profile");
  await db.travelProfile.update({
    where: { userId: user.id },
    data: { pace: "RELAXED", budgetTier: "MODERATE", dayRhythm: "NIGHT_OWL" },
  });
  await signIn(user);

  await page.goto("/profile");
  await page.getByRole("link", { name: /Pace.*Relaxed/ }).click();

  // The link opens that question, with focus on it.
  await expect(page.getByRole("button", { name: /^Pace/ })).toBeFocused();
  await page.getByRole("radio", { name: "Packed" }).check();

  // An edit survives a reload until it's saved.
  await page.reload();
  await expect(page.getByRole("button", { name: /^Pace/ })).toContainText("Packed");

  // Clearing an answer saves it as unanswered.
  await page.getByRole("button", { name: /^Daily rhythm/ }).click();
  await page.getByRole("button", { name: "Clear" }).click();

  const shot = testInfo.outputPath("profile.png");
  await page.screenshot({ path: shot, fullPage: true });
  await testInfo.attach("profile", { path: shot, contentType: "image/png" });
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("link", { name: /Pace.*Packed/ })).toBeVisible();
  const saved = await db.travelProfile.findUniqueOrThrow({
    where: { userId: user.id },
  });
  expect(saved.pace).toBe("PACKED");
  expect(saved.dayRhythm).toBeNull();
  // Untouched answers stay as they were.
  expect(saved.budgetTier).toBe("MODERATE");
});

test("Cancel drops unsaved edits", async ({ page, db, signIn }) => {
  const user = await createUser(db, "Cal Cancels");
  await db.travelProfile.update({
    where: { userId: user.id },
    data: { pace: "RELAXED" },
  });
  await signIn(user);

  await page.goto("/onboarding?next=/profile&q=pace");
  await page.getByRole("radio", { name: "Packed" }).check();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.getByRole("link", { name: /Pace.*Relaxed/ }).click();
  await expect(page.getByRole("button", { name: /^Pace/ })).toContainText("Relaxed");
});

test("tapping an interest moves it from love to skip", async ({ page, db, signIn }) => {
  const user = await createUser(db, "Lou Loves");
  await db.travelProfile.update({
    where: { userId: user.id },
    data: { pace: "BALANCED", interests: { create: { tag: "FOOD", weight: 2 } } },
  });
  await signIn(user);

  await page.goto("/onboarding?next=/profile&q=interests-skip");
  await page.getByRole("button", { name: `${INTEREST_LABELS.FOOD}, love` }).click();
  await expect(
    page.getByRole("button", { name: `${INTEREST_LABELS.FOOD}, skip` }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);

  const interests = await db.travelInterest.findMany({
    where: { profile: { userId: user.id } },
    select: { tag: true, weight: true },
  });
  expect(interests).toEqual([{ tag: "FOOD", weight: -2 }]);
});

test("trip answers start from the usual ones and keep them on save", async ({
  page,
  db,
  signIn,
}) => {
  const user = await createUser(db, "Ines Inherits");
  await db.travelProfile.update({
    where: { userId: user.id },
    data: { budgetTier: "COMFORT" },
  });
  const trip = await db.trip.create({
    data: {
      title: `Inherit trip ${user.id}`,
      destination: "Porto, Portugal",
      members: { create: { userId: user.id, role: "OWNER" } },
    },
  });
  await signIn(user);

  await page.goto(`/trips/${trip.id}/preferences/onboarding`);
  const budget = page.getByRole("button", { name: /^Budget/ });
  await expect(budget).toContainText("Comfortable");
  await expect(budget).toContainText("Your usual");

  await page.getByLabel("Don't want to miss").fill("A port tasting");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(`/trips/${trip.id}/preferences`);

  const saved = await db.tripPreference.findFirstOrThrow({
    where: { userId: user.id, tripId: trip.id },
  });
  expect(saved).toMatchObject({ budgetComfort: "COMFORT", mustDo: "A port tasting" });
});

test("everyone's answers show on the trip, one person at a time on a phone", async ({
  page,
  db,
  signIn,
  isMobile,
}) => {
  const [you, maya] = [await createUser(db, "Yan You"), await createUser(db, "Maya Moon")];
  await db.travelProfile.update({
    where: { userId: you.id },
    data: { pace: "BALANCED", interests: { create: { tag: "NIGHTLIFE", weight: -2 } } },
  });
  await db.travelProfile.update({
    where: { userId: maya.id },
    data: {
      budgetTier: "COMFORT",
      lodgingStyle: "BOUTIQUE",
      dietaryNotes: "No shellfish",
      interests: { create: { tag: "NIGHTLIFE", weight: 2 } },
    },
  });
  const trip = await db.trip.create({
    data: {
      title: "People trip",
      destination: "Porto, Portugal",
      members: {
        create: [
          { userId: maya.id, role: "OWNER" },
          { userId: you.id, role: "VIEWER" },
        ],
      },
      preferences: { create: { userId: maya.id, budgetComfort: "MODERATE", mustDo: "Fado" } },
    },
  });
  await signIn(you);
  await page.goto(`/trips/${trip.id}/preferences`);

  await expect(page.getByText("Maya Moon loves it. You would skip it.")).toBeVisible();
  // A phone shows one person's answers; wider screens, a table of everyone's.
  const herAnswers = page.getByRole("region", {
    name: isMobile ? "Maya Moon" : "Everyone's answers",
  });
  if (isMobile) {
    await expect(herAnswers).toBeHidden();
    await page.getByRole("button", { name: "Maya Moon" }).click();
    await expect(page.getByText("Worth talking about")).toBeHidden();
  }
  await expect(herAnswers).toContainText("Mid-rangeJust this trip");
  await expect(herAnswers).toContainText("No shellfish");
  await expect(herAnswers).toContainText("Fado");
});
