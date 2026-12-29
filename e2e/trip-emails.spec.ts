import { createHmac } from "node:crypto";

import { AUTH_SECRET } from "./env";
import { expect, test } from "./fixtures";
import { createUser } from "./seed";

test("trip emails can be stopped from an email and turned back on in the account", async ({
  page,
  db,
  signIn,
}, testInfo) => {
  const user = await createUser(db, "Ellis Email");
  const token = createHmac("sha256", AUTH_SECRET)
    .update(`trip-emails-off:${user.id}`)
    .digest("base64url");
  const offAt = async () =>
    (await db.user.findUniqueOrThrow({ where: { id: user.id } })).tripEmailsOffAt;

  // Signed out, as when opening an email on another device.
  await page.goto(`/unsubscribe?user=${user.id}&token=${token}`);
  expect(await offAt()).toBeNull();
  await page.getByRole("button", { name: "Stop emails" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  expect(await offAt()).not.toBeNull();

  await page.goto(`/unsubscribe?user=${user.id}&token=wrong`);
  await expect(page.getByText("This link no longer works.")).toBeVisible();

  await signIn(user);
  await page.goto("/account");
  const setting = page.getByRole("checkbox", { name: /Email me about my trips/ });
  await expect(setting).not.toBeChecked();
  await setting.check();
  await expect(setting).toBeEnabled();
  const shot = testInfo.outputPath("account.png");
  await page.screenshot({ path: shot, fullPage: true });
  await testInfo.attach("account", { path: shot, contentType: "image/png" });
  await page.reload();
  await expect(setting).toBeChecked();
  expect(await offAt()).toBeNull();
});
