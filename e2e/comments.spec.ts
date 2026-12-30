import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("the group talks about an idea, and the comments follow it onto the plan", async ({
  page,
  db,
  signIn,
}) => {
  const ken = await createUser(db, "Ken");
  const maya = await createUser(db, "Maya");
  const day = new Date("2030-06-01T00:00:00.000Z");
  const trip = await db.trip.create({
    data: {
      title: "Osaka weekend",
      startDate: day,
      endDate: day,
      days: { create: { date: day } },
      ideas: { create: { title: "Ramen class" } },
      members: {
        create: [
          { userId: ken.id, role: "OWNER" },
          { userId: maya.id, role: "VIEWER" },
        ],
      },
    },
  });
  const dialog = page.getByRole("dialog", { name: "Comments" });
  const comment = page.getByRole("button", { name: /^Comments on Ramen class/ });

  // A viewer starts the conversation.
  await signIn(maya);
  await page.goto(`/trips/${trip.id}/ideas`);
  await comment.click();
  await expect(dialog.getByLabel("Your comment")).toBeFocused();
  await dialog.getByLabel("Your comment").fill("This one? https://ramen.example/class");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await expect(dialog.getByRole("link")).toHaveAttribute("href", "https://ramen.example/class");
  await expect(dialog.getByLabel("Your comment")).toHaveValue("");

  // The owner adds the idea to the plan, where the comment is waiting.
  await signIn(ken);
  await page.goto(`/trips/${trip.id}/ideas`);
  await expect(comment).toHaveAccessibleName("Comments on Ramen class, 1, 1 new");
  await page.getByRole("button", { name: "Add to itinerary" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Add/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(`/trips/${trip.id}`);
  await expect(comment).toHaveAccessibleName("Comments on Ramen class, 1, 1 new");

  // Opening it marks it read; as the owner, they can delete it.
  await comment.click();
  await expect(dialog.getByText("New", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(comment).toHaveAccessibleName("Comments on Ramen class, 1");
  await comment.click();
  page.once("dialog", (confirm) => confirm.accept());
  await dialog.getByRole("button", { name: "Delete Maya's comment" }).click();
  await expect(dialog.getByText("No comments yet.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(comment).toHaveAccessibleName("Comments on Ramen class");
});
