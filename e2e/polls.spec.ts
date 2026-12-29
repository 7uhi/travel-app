import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("a group votes in a poll and sees the winner once it closes", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const [owner, friend] = [await createUser(db, "Pia Poll"), await createUser(db, "Finn Friend")];
  const trip = await db.trip.create({
    data: {
      title: "Poll trip",
      startDate: new Date("2030-06-01T00:00:00.000Z"),
      endDate: new Date("2030-06-02T00:00:00.000Z"),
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
  await page.goto(`/trips/${trip.id}/ideas`);
  await page.getByRole("button", { name: "New poll" }).click();
  const dialog = page.getByRole("dialog", { name: "New poll" });
  await dialog.getByLabel("Question").fill("Where should we stay?");
  await dialog.getByRole("textbox", { name: "Option 1" }).fill("Beach house");
  await dialog.getByRole("textbox", { name: "Option 2" }).fill("Hotel in town");
  await dialog.getByRole("button", { name: "Add option" }).click();
  await dialog.getByRole("textbox", { name: "Option 3" }).fill("Campsite by the lake");
  await attach("new-poll");
  await dialog.getByRole("button", { name: "Start poll" }).click();
  await expect(dialog).toBeHidden();

  const house = page.getByRole("button", { name: /^Beach house/ });
  const hotel = page.getByRole("button", { name: /^Hotel in town/ });
  await hotel.click();
  await expect(hotel).toHaveAttribute("aria-pressed", "true");
  await house.click();
  await expect(house).toHaveAttribute("aria-pressed", "true");
  await expect(hotel).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("1 of 2 voted")).toBeVisible();
  await expect(page.getByText("You can change your vote until voting closes.")).toBeVisible();
  await expect(page.getByText(/Voting closes .*11:59/)).toBeVisible();

  // A viewer votes but can't manage the poll.
  await signIn(friend);
  await page.reload();
  await expect(page.getByRole("button", { name: "Close voting" })).toHaveCount(0);
  await house.click();
  await expect(page.getByText("2 of 2 voted")).toBeVisible();

  await signIn(owner);
  await page.reload();
  await attach("open-poll");
  await page.getByRole("button", { name: "Close voting" }).click();
  await expect(page.getByText("Beach house won")).toBeVisible();
  await expect(house).toHaveCount(0);
  await attach("closed-poll");

  await page.getByRole("button", { name: "Reopen" }).click();
  await page.getByRole("dialog", { name: "Reopen poll" }).getByRole("button", { name: "Reopen" }).click();
  await expect(house).toHaveAttribute("aria-pressed", "true");
});

test("a poll can close by itself once everyone has voted", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const [owner, friend] = [await createUser(db, "Ada All"), await createUser(db, "Leo Last")];
  const trip = await db.trip.create({
    data: {
      title: "Everyone votes",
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
  await page.goto(`/trips/${trip.id}/ideas`);
  await page.getByRole("button", { name: "New poll" }).click();
  const dialog = page.getByRole("dialog", { name: "New poll" });
  await dialog.getByLabel("Question").fill("Which nights out?");
  await dialog.getByRole("textbox", { name: "Option 1" }).fill("Friday");
  await dialog.getByRole("textbox", { name: "Option 2" }).fill("Saturday");
  await dialog.getByRole("radio", { name: "All voted" }).click();
  await dialog.getByLabel("Let people pick more than one").check();
  await attach("all-voted-new");
  await dialog.getByRole("button", { name: "Start poll" }).click();

  const friday = page.getByRole("button", { name: /^Friday/ });
  const saturday = page.getByRole("button", { name: /^Saturday/ });
  const vote = page.getByRole("button", { name: "Vote", exact: true });
  await friday.click();
  await vote.click();
  await expect(page.getByText("1 of 2 voted")).toBeVisible();
  await saturday.click();
  await page.getByRole("button", { name: "Change my vote" }).click();
  await expect(page.getByText("You can change your vote until voting closes.")).toBeVisible();
  await expect(saturday).toHaveAttribute("aria-pressed", "true");

  await signIn(friend);
  await page.reload();
  // The last voter can still pick both before the poll closes.
  await friday.click();
  await saturday.click();
  await attach("all-voted-open");
  await vote.click();
  await expect(page.getByText("It's a tie: Friday, Saturday")).toBeVisible();
});
