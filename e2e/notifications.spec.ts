import type { BrowserContext, Page } from "@playwright/test";

import { fakeDevice } from "../tests/push-device";
import { MAILBOX_URL } from "./env";
import { expect, test } from "./fixtures";
import { createUser } from "./seed";
import { sessionCookie } from "./session";

test.use({ serviceWorkers: "allow" });

type Device = ReturnType<typeof fakeDevice>;

/** Signs the browser up with `device` instead of Google's push service, which tests can't reach. */
async function standIn(context: BrowserContext, device: Device) {
  await context.grantPermissions(["notifications"]);
  await context.addInitScript((subscription) => {
    const KEY = "e2e-push-key";
    const current = () => {
      const key = localStorage.getItem(KEY);
      if (!key) return null;
      const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
      return {
        endpoint: subscription.endpoint,
        options: { applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer },
        toJSON: () => subscription,
        unsubscribe: async () => {
          localStorage.removeItem(KEY);
          return true;
        },
      };
    };
    PushManager.prototype.getSubscription = async () => current() as never;
    PushManager.prototype.subscribe = async (options) => {
      localStorage.setItem(KEY, options!.applicationServerKey as string);
      return current() as never;
    };
    // Headless browsers answer "denied" whatever was granted.
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Notification.requestPermission = async () => "granted";
  }, device.subscription);
}

/** Everything sent to the device so far. */
async function pushes(page: Page, device: Device) {
  const url = `${MAILBOX_URL}/pushes?to=${encodeURIComponent(device.subscription.endpoint)}`;
  const bodies: string[] = await (await page.request.get(url)).json();
  return bodies.map((body) => device.read(Buffer.from(body, "base64url")));
}

test("notifications turned on next to the polls arrive, until signing out", async ({
  page,
  context,
  browser,
  db,
  signIn,
}) => {
  const [maya, ken] = [await createUser(db, "Maya Notify"), await createUser(db, "Ken Notify")];
  const trip = await db.trip.create({
    data: {
      title: "Oslo in spring",
      startDate: new Date("2030-04-01T00:00:00.000Z"),
      endDate: new Date("2030-04-03T00:00:00.000Z"),
      members: {
        create: [
          { userId: maya.id, role: "OWNER" },
          { userId: ken.id, role: "EDITOR" },
        ],
      },
    },
  });
  const device = fakeDevice();
  await standIn(context, device);
  const devices = () => db.pushDevice.count({ where: { userId: ken.id } });

  await signIn(ken);
  await page.goto(`/trips/${trip.id}/ideas`);
  const offer = page.getByText("Get notified about new polls and comments?");
  await expect(offer).toBeVisible();
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(offer).toBeHidden();
  expect(await pushes(page, device)).toMatchObject([{ title: "Notifications are on" }]);

  // Ken's own poll is no news to Ken; Maya's is.
  const askGroup = async (by: Page, question: string) => {
    await by.goto(`/trips/${trip.id}/ideas`);
    await by.getByRole("button", { name: "New poll" }).click();
    const form = by.getByRole("dialog");
    await form.getByLabel("Question").fill(question);
    await form.getByLabel("Option 1").fill("Yes");
    await form.getByLabel("Option 2").fill("No");
    await form.getByRole("button", { name: "Start poll" }).click();
    await expect(form).toBeHidden();
  };
  await askGroup(page, "Shall we ski?");
  const elsewhere = await browser.newContext();
  await elsewhere.addCookies([await sessionCookie(maya)]);
  await askGroup(await elsewhere.newPage(), "Shall we sail?");
  await elsewhere.close();
  const poll = {
    title: "Oslo in spring has a new poll",
    body: "Shall we sail?",
    path: `/trips/${trip.id}/ideas`,
  };
  await expect.poll(async () => (await pushes(page, device)).slice(1)).toMatchObject([poll]);

  await page.goto("/account");
  const setting = page.getByRole("checkbox", { name: /Notify me on this device/ });
  await expect(setting).toBeChecked();
  await setting.uncheck();
  await expect(setting).toBeEnabled();
  expect(await devices()).toBe(0);
  await setting.check();
  await expect(setting).toBeEnabled();
  await page.reload();
  await expect(setting).toBeChecked();
  expect(await devices()).toBe(1);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("e2e-push-key"))).toBeNull();
});

test("the offer stays away after Not now, and for someone alone on a trip", async ({
  page,
  context,
  db,
  signIn,
}) => {
  const [solo, friend] = [await createUser(db, "Sol Notify"), await createUser(db, "Fay Notify")];
  const trip = await db.trip.create({
    data: { title: "Solo so far", members: { create: { userId: solo.id, role: "OWNER" } } },
  });
  await standIn(context, fakeDevice());
  await signIn(solo);
  const offer = page.getByText("Get notified about new polls and comments?");
  const heading = page.getByRole("heading", { name: "Polls" });
  await page.goto(`/trips/${trip.id}/ideas`);
  await expect(heading).toBeVisible();
  await expect(offer).toBeHidden();

  await db.tripMember.create({ data: { tripId: trip.id, userId: friend.id, role: "VIEWER" } });
  await page.reload();
  await expect(offer).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toBeHidden();
  await page.reload();
  await expect(heading).toBeVisible();
  await page.waitForTimeout(500);
  await expect(offer).toBeHidden();
});

test("the worker shows a message and opens its page", async ({ page, context, db, signIn }) => {
  const user = await createUser(db, "Wren Worker");
  await context.grantPermissions(["notifications"]);
  await signIn(user);
  await page.goto("/trips");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  const [worker] = context.serviceWorkers();

  const result = await worker.evaluate(async () => {
    const scope = self as unknown as {
      registration: { showNotification: (...args: unknown[]) => Promise<void> };
      clients: { openWindow: (url: string) => Promise<null> };
    };
    const shown: unknown[][] = [];
    const opened: string[] = [];
    scope.registration.showNotification = async (...args) => void shown.push(args);
    scope.clients.openWindow = async (url) => {
      opened.push(url);
      return null;
    };
    const message = { title: "Oslo", body: "New poll", path: "/trips/1/ideas", tag: "t" };
    self.dispatchEvent(
      new (self as never as { PushEvent: new (type: string, init: object) => Event }).PushEvent(
        "push",
        { data: JSON.stringify(message) },
      ),
    );
    let closed = false;
    const click = Object.assign(new Event("notificationclick"), {
      notification: { close: () => (closed = true), data: { path: message.path } },
      waitUntil: () => {},
    });
    self.dispatchEvent(click);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { shown, opened: opened.map((url) => new URL(url).pathname), closed };
  });
  expect(result).toMatchObject({
    shown: [["Oslo", { body: "New poll", tag: "t", data: { path: "/trips/1/ideas" } }]],
    opened: ["/trips/1/ideas"],
    closed: true,
  });
});
