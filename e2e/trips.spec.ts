import { expect, test } from "./fixtures";
import { createUser, TRIP } from "./seed";

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/trips");

  await expect(page).toHaveURL(/\/signin\?callbackUrl=/);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test("a failed Google sign-in explains itself and offers another try", async ({ page }) => {
  await page.goto("/signin?error=AccessDenied&callbackUrl=%2Ftrips");

  await expect(page.getByText("Google didn't let that account in.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test.describe("as the owner", () => {
  test.use({ signedInAs: "owner" });

  test("the trip list shows the seeded trip and opens it", async ({ page }) => {
    await page.goto("/trips");

    const card = page.getByRole("link", { name: new RegExp(TRIP.title) });
    await expect(card).toContainText(TRIP.destination);
    await expect(card).toContainText("owner");

    await card.click();
    await expect(page).toHaveURL(`/trips/${TRIP.id}`);
    await expect(page.getByRole("heading", { level: 1, name: TRIP.title })).toBeVisible();
    await expect(page.getByText(TRIP.activity)).toBeVisible();
    await expect(page).toHaveTitle(`${TRIP.title} — Roam`);

    await page.getByRole("link", { name: "Expenses" }).click();
    await expect(page).toHaveTitle(`Expenses · ${TRIP.title} — Roam`);
  });
});

test.describe("as a signed-in non-member", () => {
  test.use({ signedInAs: "outsider" });

  test("the trip list is empty", async ({ page }) => {
    await page.goto("/trips");

    await expect(page.getByText("No trips yet")).toBeVisible();
  });

  test("the trip page reports the trip as not found", async ({ page }) => {
    await page.goto(`/trips/${TRIP.id}`);

    await expect(page.getByRole("heading", { name: "Trip not found" })).toBeVisible();
    await expect(page.getByText(TRIP.title)).toHaveCount(0);
  });
});

test("the date poll renders the same text on the server and in the browser", async ({
  page,
  db,
  signIn,
}) => {
  const user = await createUser(db, "Polly Poll");
  const day = (n: number) => new Date(Date.UTC(2030, 1, 26 + n));
  const trip = await db.trip.create({
    data: {
      title: "Poll trip",
      windowStart: day(0),
      windowEnd: day(20),
      durationDays: 4,
      members: { create: { userId: user.id, role: "OWNER" } },
      availability: {
        create: [0, 1, 2, 3].map((n) => ({ userId: user.id, date: day(n) })),
      },
    },
  });
  await signIn(user);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByText("Best windows")).toBeVisible();
  await page.waitForLoadState("networkidle");

  // A date range formatted differently on each side is React error #418.
  expect(errors).toEqual([]);
});
