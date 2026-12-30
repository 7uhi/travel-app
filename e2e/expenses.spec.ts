import { expect, test } from "./fixtures";
import { seedSharedDinner } from "./seed";

test("a viewer opens an expense's breakdown without being able to change it", async ({ page, db, signIn }) => {
  const { trip, host, editor, viewer } = await seedSharedDinner(db);
  await signIn(viewer);
  await page.goto(`/trips/${trip.id}/expenses`);

  await expect(page.getByRole("button", { name: "Edit expense" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete expense" })).toHaveCount(0);
  await page.getByRole("button", { name: /Dinner.*view details/ }).click();

  const dialog = page.getByRole("dialog", { name: "Dinner" });
  await expect(dialog.getByText("$30.00")).toBeVisible();
  await expect(dialog.getByText(host.name)).toHaveCount(2);
  await expect(dialog.getByText("Equally between 3 people")).toBeVisible();
  const shares = dialog.getByRole("listitem");
  await expect(shares).toHaveCount(3);
  for (const name of [host.name, editor.name, `${viewer.name} (you)`]) {
    await expect(shares.filter({ hasText: name })).toContainText("$10.00");
  }
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Edit|Delete|Save/ })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the owner sets the budget on Expenses, and the plan doesn't show it", async ({ page, db, signIn }) => {
  const { trip, host } = await seedSharedDinner(db);
  await signIn(host);
  await page.goto(`/trips/${trip.id}/expenses`);

  const budget = page.getByRole("region", { name: "Budget" });
  await budget.getByRole("button", { name: "Set budget" }).click();
  const dialog = page.getByRole("dialog", { name: "Trip budget" });
  await dialog.getByLabel("Budget for the whole group").fill("500");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(budget).toHaveText(/Planned\$0Spent\$30Budget\$500/);

  await page.goto(`/trips/${trip.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Budget" })).toHaveCount(0);
});

test("an expense paid in yen is converted, and the card's figure can replace the rate's", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const { trip, host } = await seedSharedDinner(db);
  const shoot = async (name: string) => {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  };
  await signIn(host);
  await page.goto(`/trips/${trip.id}/expenses`);
  await page.getByRole("button", { name: "Add expense" }).click();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  const total = dialog.getByLabel("Total in USD");
  const currency = dialog.getByRole("combobox", { name: "Currency" });

  await dialog.getByLabel("Description").fill("Ramen");
  await expect(total).toHaveCount(0);
  await currency.selectOption("JPY");
  await dialog.getByLabel(/^Amount/).fill("5000");
  await expect(total).toHaveValue("31.00");
  await expect(dialog.getByText(/^1 USD = 161\.29 JPY on /)).toBeVisible();
  await expect(dialog.getByText("¥1,666–¥1,667 each · 3 people")).toBeVisible();
  await shoot("expense-yen");
  await total.fill("32.5");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  const row = page.getByRole("button", { name: /Ramen.*view details/ });
  await expect(row).toContainText("$32.50");
  await expect(row).toContainText("¥5,000");
  await shoot("expense-list");
  await row.click();
  await expect(page.getByRole("dialog", { name: "Ramen" })).toContainText("1 USD = 153.85 JPY");
  await shoot("expense-details");
  await page.keyboard.press("Escape");

  // Editing starts from what was typed. A new amount follows the rate again.
  await page.getByRole("listitem").filter({ hasText: "Ramen" }).getByRole("button", { name: "Edit expense" }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await expect(edit.getByLabel(/^Amount/)).toHaveValue("5000");
  await expect(edit.getByLabel("Total in USD")).toHaveValue("32.50");
  await edit.getByLabel(/^Amount/).fill("10000");
  await expect(edit.getByLabel("Total in USD")).toHaveValue("62.00");

  // Without a rate, the total is typed by hand.
  await edit.getByRole("combobox", { name: "Currency" }).selectOption("KRW");
  await expect(edit.getByText("Couldn't get the exchange rate. Type what it came to in USD.")).toBeVisible();
  await expect(edit.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await edit.getByLabel("Total in USD").fill("7");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeHidden();
  expect(await db.expense.findFirst({ where: { description: "Ramen" } })).toMatchObject({
    amountCents: 700,
    paidCents: BigInt(1_000_000),
    paidCurrency: "KRW",
  });
});
