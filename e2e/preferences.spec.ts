import { expect, test } from "./fixtures";
import { createUser } from "./seed";
import {
  INTEREST_LABELS,
  PACE_LABELS,
  findQuestion,
} from "../lib/preference-questions";

/** Each test seeds its own users and trips, so projects and retries never share data. */

function prompt(id: string): string {
  const question = findQuestion(id);
  if (!question) throw new Error(`No question "${id}"`);
  return question.prompt;
}

function optionLabel(id: string, value: string): string {
  const option = findQuestion(id)?.options?.find((o) => o.value === value);
  if (!option) throw new Error(`No option "${value}" on "${id}"`);
  return option.label;
}

test("a blank profile is invited to set up, and the deck starts at question one", async ({
  page,
  db,
  signIn,
}) => {
  // createUser saves an empty profile row: answered "nothing" rather than never asked.
  const user = await createUser(db, "Bea Blank");
  await signIn(user);

  await page.goto("/trips");
  await expect(page.getByText("Set up your travel profile")).toBeVisible();
  await page.getByRole("link", { name: "Answer a few questions" }).click();

  await expect(page.getByRole("heading", { name: prompt("pace") })).toBeVisible();
  await expect(page.getByText("1 of 8")).toBeVisible();
});

test("one answer can be changed straight from the profile card", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const user = await createUser(db, "Pat Profile");
  await db.travelProfile.update({
    where: { userId: user.id },
    data: { pace: "RELAXED", budgetTier: "MODERATE" },
  });
  await signIn(user);

  await page.goto("/trips");
  await page.getByRole("link", { name: new RegExp(PACE_LABELS.RELAXED) }).click();

  // The deep link opens that one question, not the start of the deck.
  await expect(page.getByRole("heading", { name: prompt("pace") })).toBeVisible();
  await page.getByRole("radio", { name: optionLabel("pace", "PACKED") }).click();

  // Answering returns to the review, with the edit marked, ready to save.
  await expect(page.getByRole("heading", { name: "Your answers" })).toBeVisible();
  await expect(page.getByText("Changed")).toHaveCount(1);
  const shot = testInfo.outputPath("review-after-edit.png");
  await page.screenshot({ path: shot, fullPage: true });
  await testInfo.attach("review-after-edit", { path: shot, contentType: "image/png" });
  await page.getByRole("button", { name: "Save answers" }).click();

  await expect(page).toHaveURL(/\/trips$/);
  await expect(
    page.getByRole("link", { name: new RegExp(PACE_LABELS.PACKED) }),
  ).toBeVisible();
  const saved = await db.travelProfile.findUniqueOrThrow({
    where: { userId: user.id },
  });
  expect(saved.pace).toBe("PACKED");
  // Untouched answers stay as they were.
  expect(saved.budgetTier).toBe("MODERATE");
});

test("an interest can't be both loved and skipped", async ({ page, db, signIn }) => {
  const user = await createUser(db, "Lou Loves");
  await db.travelProfile.update({
    where: { userId: user.id },
    data: { pace: "BALANCED", interests: { create: { tag: "FOOD", weight: 2 } } },
  });
  await signIn(user);

  await page.goto("/onboarding?next=/trips&q=interests-skip");
  const food = page.getByRole("checkbox", { name: INTEREST_LABELS.FOOD });
  await expect(food).toHaveAccessibleDescription("In “Loves”");
  await food.click();
  await expect(food).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Done" }).click();

  await expect(page.getByRole("heading", { name: "Your answers" })).toBeVisible();
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page).toHaveURL(/\/trips$/);

  const interests = await db.travelInterest.findMany({
    where: { profile: { userId: user.id } },
    select: { tag: true, weight: true },
  });
  expect(interests).toEqual([{ tag: "FOOD", weight: -2 }]);
});

test("the trip deck keeps an inherited answer with Continue instead of clearing it", async ({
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
  await expect(
    page.getByRole("heading", { name: prompt("trip-budget-comfort") }),
  ).toBeVisible();
  await expect(page.getByText("Your usual answer.")).toBeVisible();
  await expect(
    page.getByRole("radio", { name: optionLabel("trip-budget-comfort", "COMFORT") }),
  ).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: prompt("trip-interests-up") }),
  ).toBeVisible();

  // The kept answer reads back on the review, not as "Skipped".
  await page.getByRole("button", { name: "All answers" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: prompt("trip-budget-comfort") }),
  ).toContainText(optionLabel("trip-budget-comfort", "COMFORT"));
});
