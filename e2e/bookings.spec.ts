import { expect, test } from "./fixtures";
import { createUser, seedSharedDinner } from "./seed";

test("bookings show on their tab and on the itinerary, private ones only to their owner", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const [owner, friend] = [await createUser(db, "Bea Booker"), await createUser(db, "Finn Friend")];
  const trip = await db.trip.create({
    data: {
      title: "Booking trip",
      destination: "Lisbon, Portugal",
      startDate: new Date("2030-06-01T00:00:00.000Z"),
      endDate: new Date("2030-06-02T00:00:00.000Z"),
      days: {
        create: [
          {
            date: new Date("2030-06-01T00:00:00.000Z"),
            activities: {
              create: { title: "Dinner in Alfama", time: new Date("2030-06-01T20:00:00.000Z") },
            },
          },
          { date: new Date("2030-06-02T00:00:00.000Z") },
        ],
      },
      members: {
        create: [
          { userId: owner.id, role: "OWNER" },
          { userId: friend.id, role: "VIEWER" },
        ],
      },
    },
  });
  const attach = async (name: string) => {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(name, { path, contentType: "image/png" });
  };

  await signIn(owner);
  await page.goto(`/trips/${trip.id}/bookings`);
  const add = page.getByRole("button", { name: "Add booking" });
  const dialog = page.getByRole("dialog", { name: "Add booking" });

  await add.click();
  await dialog.getByLabel("Type").selectOption("Stay");
  await dialog.getByLabel("Title").fill("Casa Azul");
  await dialog.getByLabel("Check in", { exact: true }).fill("2030-06-01");
  await dialog.getByLabel("Check in time").fill("15:00");
  await dialog.getByLabel("Check out", { exact: true }).fill("2030-06-02");
  await dialog.getByLabel("Confirmation number").fill("AZ-991");
  await dialog.getByLabel("Location").fill("Rua das Flores 12");
  await dialog.getByLabel("Link").fill("booking.com/azul");
  await attach("add-booking");
  await dialog.getByRole("button", { name: "Add booking" }).click();
  await expect(dialog).toBeHidden();

  await add.click();
  await dialog.getByLabel("Title").fill("TP 202");
  await dialog.getByLabel("From").fill("ewr");
  await dialog.getByLabel("To", { exact: true }).fill("LIS");
  await dialog.getByLabel("Departs", { exact: true }).fill("2030-06-01");
  await dialog.getByLabel("Departs time").fill("09:40");
  await dialog.getByLabel("Arrives", { exact: true }).fill("2030-05-01");
  await dialog.getByRole("radio", { name: "Only me" }).click();
  await dialog.getByRole("button", { name: "Add booking" }).click();
  // A mistake keeps what was typed.
  await expect(dialog.getByText("The end is before the start.")).toBeVisible();
  await dialog.getByLabel("Arrives", { exact: true }).fill("2030-06-01");
  await dialog.getByLabel("Arrives time").fill("12:55");
  await dialog.getByRole("button", { name: "Add booking" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["TP 202", "Casa Azul"]);
  await expect(page.getByText("Only you", { exact: true })).toBeVisible();
  await expect(page.getByText("AZ-991")).toBeVisible();
  await expect(page.getByText("EWR")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await attach("bookings");

  await page.goto(`/trips/${trip.id}`);
  const flight = page.getByRole("group", { name: "TP 202, EWR to LIS" });
  await expect(flight).toContainText("09:40");
  await expect(flight).toContainText("12:55");
  await expect(page.getByText("15:00, Casa Azul")).toBeVisible();
  await attach("itinerary");

  await page.goto("about:blank");
  await signIn(friend);
  await page.goto(`/trips/${trip.id}/bookings`);
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Casa Azul"]);
  await expect(page.getByRole("button", { name: "Edit Casa Azul" })).toHaveCount(0);
  await add.click();
  await expect(dialog.getByText("Only you can see this booking.")).toBeVisible();
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  // Pages still loading would sign the friend back in, so leave first.
  await page.goto("about:blank");
  await signIn(owner);
  await page.goto(`/trips/${trip.id}/bookings`);
  await page.getByRole("button", { name: "Edit Casa Azul" }).click();
  page.once("dialog", (confirm) => confirm.accept());
  await page.getByRole("dialog", { name: "Edit booking" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["TP 202"]);
});

test("a booking's cost counts in the budget, and goes into Expenses in one step", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const { trip, host } = await seedSharedDinner(db);
  await db.trip.update({ where: { id: trip.id }, data: { totalBudget: 1000 } });
  const attach = async (name: string) => {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(name, { path, contentType: "image/png" });
  };
  await signIn(host);
  await page.goto(`/trips/${trip.id}/bookings`);
  await page.getByRole("button", { name: "Add booking" }).click();
  const booking = page.getByRole("dialog", { name: "Add booking" });
  await booking.getByLabel("Type").selectOption("Stay");
  await booking.getByLabel("Title").fill("Casa Azul");
  await booking.getByLabel("Total cost").fill("600");
  await booking.getByRole("button", { name: "Add booking" }).click();
  await expect(booking).toBeHidden();
  await expect(page.getByText("$600")).toBeVisible();
  await attach("booking-cost");

  await page.goto(`/trips/${trip.id}/expenses`);
  const budget = page.getByRole("region", { name: "Budget" });
  await expect(budget).toContainText("Planned$600Spent$30Budget$1,000");
  await attach("budget-planned");

  await page.goto(`/trips/${trip.id}/bookings`);
  await page.getByRole("button", { name: "Add to Expenses: Casa Azul" }).click();
  const expense = page.getByRole("dialog", { name: "Add to Expenses" });
  await expect(expense.getByLabel("Description")).toHaveValue("Casa Azul");
  await expect(expense.getByLabel(/^Amount/)).toHaveValue("600.00");
  await expect(expense.getByLabel("Category")).toHaveValue("LODGING");
  await attach("add-to-expenses");
  await expense.getByRole("button", { name: "Add expense" }).click();
  await expect(expense).toBeHidden();

  await expect(page.getByRole("button", { name: /Add to Expenses/ })).toHaveCount(0);
  await attach("booking-logged");
  await page.getByRole("link", { name: "In Expenses" }).click();
  await expect(budget).toContainText("Planned$600Spent$630Budget$1,000");
  await attach("budget-spent");
});
