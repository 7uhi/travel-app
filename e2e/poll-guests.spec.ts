import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("someone without an account votes through a poll's link, and an editor manages it", async ({
  page,
  browser,
  db,
  signIn,
}, testInfo) => {
  const owner = await createUser(db, "Pia Poll");
  const trip = await db.trip.create({
    data: {
      title: "Secret trip name",
      startDate: new Date("2030-06-01T00:00:00.000Z"),
      endDate: new Date("2030-06-02T00:00:00.000Z"),
      members: { create: { userId: owner.id, role: "OWNER" } },
      polls: {
        create: {
          question: "Where should we stay?",
          createdById: owner.id,
          options: {
            create: ["Beach house", "Hotel in town"].map((label, position) => ({ label, position })),
          },
        },
      },
    },
  });
  await signIn(owner);
  await page.goto(`/trips/${trip.id}/ideas`);
  await page.getByRole("button", { name: "Share", exact: true }).last().click();
  const dialog = page.getByRole("dialog", { name: "Share this poll" });
  await dialog.getByRole("button", { name: "Create link" }).click();
  const link = await dialog.getByLabel("Poll link").inputValue();

  const { viewport, isMobile, hasTouch } = testInfo.project.use;
  const visitor = await browser.newContext({ viewport, isMobile, hasTouch });
  const guest = await visitor.newPage();
  const shoot = async (target: typeof page, name: string) => {
    const path = testInfo.outputPath(`${name}.png`);
    await target.screenshot({ path, fullPage: true });
    await testInfo.attach(name, { path, contentType: "image/png" });
  };
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: "Where should we stay?" })).toBeVisible();
  await expect(guest.getByText("Pia Poll is asking")).toBeVisible();
  await expect(guest.getByText(trip.title)).toHaveCount(0);
  await guest.getByRole("radio", { name: /Beach house/ }).check();
  await guest.getByLabel("Your name").fill("Gus Guest");
  await shoot(guest, "guest-ballot");
  await guest.getByRole("button", { name: "Vote", exact: true }).click();
  await expect(guest.getByText("Your vote is in.")).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("radio", { name: /Beach house 1 vote/ })).toBeChecked();
  await guest.getByRole("radio", { name: /Hotel in town/ }).check();
  await guest.getByRole("button", { name: "Change my vote" }).click();
  await expect(guest.getByText("Hotel in town1 vote")).toBeVisible();

  await page.reload();
  await expect(page.getByText("0 of 1 voted + 1 guest")).toBeVisible();
  await shoot(page, "poll-with-guest");
  await page.getByRole("button", { name: "Share", exact: true }).last().click();
  await shoot(page, "share-poll");
  await dialog.getByRole("button", { name: "Remove Gus Guest's vote" }).click();
  await expect(dialog.getByText("Gus Guest")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Turn off link" }).click();
  await expect(dialog.getByRole("button", { name: "Create link" })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "This poll won't open" })).toBeVisible();
  await visitor.close();
});
