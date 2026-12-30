import { expect, test } from "./fixtures";
import { createUser } from "./seed";

const date = new Date("2030-06-01T00:00:00.000Z");
/** Coming back to the page looks for changes at once. */
const comeBack = () => window.dispatchEvent(new Event("focus"));

test("an open trip shows what others change, without disturbing what's being typed", async ({
  page,
  db,
  signIn,
}) => {
  const [ken, maya] = [await createUser(db, "Ken"), await createUser(db, "Maya")];
  const trip = await db.trip.create({
    data: {
      title: "Live trip",
      startDate: date,
      endDate: date,
      days: { create: { date, activities: { create: { title: "Boat ride" } } } },
      members: {
        create: [
          { userId: maya.id, role: "OWNER" },
          { userId: ken.id, role: "EDITOR" },
        ],
      },
    },
    include: { days: { include: { activities: true } } },
  });
  const [day] = trip.days;
  const [boat] = day.activities;
  const plan = (title: string) => page.getByRole("main").getByText(title, { exact: true });

  await signIn(ken);
  await page.goto(`/trips/${trip.id}`);
  await expect(plan("Boat ride")).toBeVisible();

  // Nothing changed, so the page isn't sent again.
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.headers()["rsc"] && !request.headers()["next-router-prefetch"]) sent.push(request.url());
  });
  const unchanged = page.waitForResponse("**/version");
  await page.evaluate(comeBack);
  await unchanged;
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);

  // Nobody touches the page.
  await db.activity.create({ data: { tripDayId: day.id, title: "Picnic" } });
  await expect(plan("Picnic")).toBeVisible({ timeout: 20_000 });
  expect(sent).toHaveLength(1);

  // A change waits for an open form.
  await page.getByRole("button", { name: /^Add to / }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Title").fill("Half a thought");
  await db.activity.create({ data: { tripDayId: day.id, title: "Museum" } });
  const looked = page.waitForResponse("**/version");
  await page.evaluate(comeBack);
  await looked;
  await page.waitForTimeout(1_500);
  await expect(form.getByLabel("Title")).toHaveValue("Half a thought");
  await expect(page.getByText("Museum", { exact: true })).toHaveCount(0);
  await form.getByRole("button", { name: "Close" }).click();
  await expect(plan("Museum")).toBeVisible();

  // Open comments get the reply, and keep what's typed.
  await page.getByRole("button", { name: "Comments on Boat ride" }).click();
  const comments = page.getByRole("dialog", { name: "Comments" });
  await comments.getByLabel("Your comment").fill("I was just about to");
  await db.activity.update({
    where: { id: boat.id },
    data: {
      conversation: {
        create: { trip: { connect: { id: trip.id } }, comments: { create: { text: "Booked!", authorId: maya.id } } },
      },
    },
  });
  await page.evaluate(comeBack);
  await expect(comments.getByText("Booked!")).toBeVisible();
  await expect(comments.getByLabel("Your comment")).toHaveValue("I was just about to");
  await comments.getByRole("button", { name: "Close" }).click();

  // Someone taken off the trip doesn't keep looking at it.
  await db.tripMember.delete({ where: { userId_tripId: { userId: ken.id, tripId: trip.id } } });
  await page.evaluate(comeBack);
  await expect(plan("Boat ride")).toHaveCount(0);
});

test("the map gets places others add", async ({ page, db, signIn }) => {
  const user = await createUser(db, "Map Watcher");
  const located = (title: string, longitude: number) => ({
    title,
    locationName: title,
    latitude: 38.7,
    longitude,
    mapQuery: title,
  });
  const trip = await db.trip.create({
    data: {
      title: "Live map",
      startDate: date,
      endDate: date,
      days: { create: { date, activities: { create: located("Belém Tower", -9.21) } } },
      members: { create: { userId: user.id, role: "OWNER" } },
    },
    include: { days: true },
  });
  await signIn(user);
  await page.goto(`/trips/${trip.id}/map`);
  await expect(page.getByRole("button", { name: /Belém Tower/ })).toBeVisible();
  await db.activity.create({ data: { tripDayId: trip.days[0].id, ...located("Oceanarium", -9.09) } });
  await page.evaluate(comeBack);
  await expect(page.getByRole("button", { name: /Oceanarium/ })).toBeVisible();
});
