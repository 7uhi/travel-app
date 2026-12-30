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
    // Trips come first; the travel profile has its own tab.
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Trips" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Travel profile" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Travel profile" })).toBeVisible();
    await nav.getByRole("link", { name: "Trips" }).click();
    await expect(page).toHaveURL("/trips");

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

test("free days are marked by tapping the first and last day of a range", async ({
  page,
  db,
  signIn,
}) => {
  const user = await createUser(db, "Rae Range");
  const trip = await db.trip.create({
    data: {
      title: "Range trip",
      windowStart: new Date(Date.UTC(2030, 6, 1)),
      windowEnd: new Date(Date.UTC(2030, 7, 31)),
      durationDays: 4,
      members: { create: { userId: user.id, role: "OWNER" } },
    },
  });
  await signIn(user);
  await page.goto(`/trips/${trip.id}`);
  const day = (label: string) => page.getByRole("button", { name: new RegExp(`${label}\\b.*free`) });

  await day("Jul 30").click();
  await expect(page.getByText("Now tap your last free day")).toBeVisible();
  await day("Aug 2").click();
  await expect(page.getByText("Tap your first free day")).toBeVisible();
  await expect(day("Jul 31")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("4 days marked")).toBeVisible();

  // One day on its own, then one day taken back out of the range.
  await day("Aug 10").click();
  await day("Aug 10").click();
  await day("Jul 31").click();
  await expect(page.getByText("4 days marked")).toBeVisible();

  await page.getByRole("button", { name: "Save availability" }).click();
  // The "Who's responded" count comes from the server, so it waits for the save.
  await expect(page.getByText("4 days", { exact: true })).toBeVisible();
  const saved = await db.availabilityDay.findMany({
    where: { tripId: trip.id },
    orderBy: { date: "asc" },
  });
  expect(saved.map((d) => d.date.toISOString().slice(0, 10))).toEqual([
    "2030-07-30",
    "2030-08-01",
    "2030-08-02",
    "2030-08-10",
  ]);

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("0 days marked")).toBeVisible();
});
