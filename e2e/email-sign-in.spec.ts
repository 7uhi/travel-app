import { randomUUID } from "node:crypto";

import type { APIRequestContext } from "@playwright/test";

import { MAILBOX_URL } from "./env";
import { expect, test } from "./fixtures";
import { createUser, INVITE_TOKEN, TRIP } from "./seed";

/** The code in the latest email to an address, once `count` have arrived. */
async function codeFor(request: APIRequestContext, email: string, count = 1): Promise<string> {
  let subjects: string[] = [];
  await expect
    .poll(async () => {
      const response = await request.get(`${MAILBOX_URL}/emails?to=${encodeURIComponent(email)}`);
      subjects = (await response.json()).map((message: { subject: string }) => message.subject);
      return subjects.length;
    })
    .toBe(count);
  return subjects[count - 1].slice(0, 6);
}

test("a friend with no Google account opens an invite, signs in by email, and gives a name", async ({
  page,
  request,
  db,
}, testInfo) => {
  const email = `new-${randomUUID()}@e2e.test`;
  const attach = async (name: string) => {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(name, { path, contentType: "image/png" });
  };

  await page.goto(`/invite/${INVITE_TOKEN}`);
  await attach("sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(`We sent a code to ${email}`)).toBeVisible();
  const code = await codeFor(request, email);
  await attach("code");

  // Coming back from the mail app can reload the page.
  await page.reload();
  const input = page.getByLabel("6-digit code");
  await input.fill(code === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("That code isn't right.")).toBeVisible();
  await input.fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("heading", { name: "What's your name?" })).toBeVisible();
  await attach("name");
  // The name can't be skipped by opening another page.
  await page.goto("/trips");
  await expect(page.getByRole("heading", { name: "What's your name?" })).toBeVisible();
  await page.goto(`/invite/${INVITE_TOKEN}`);
  await page.getByLabel("Name").fill("Nora New");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(new RegExp(`/invite/${INVITE_TOKEN}$`));
  await expect(page.getByRole("heading", { level: 1, name: TRIP.title })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join trip" })).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText("Nora New")).toBeVisible();
  expect(await db.user.findUnique({ where: { email } })).toMatchObject({ name: "Nora New" });
});

test("someone with an account asks for a second code and lands on their trips", async ({
  page,
  request,
  db,
}) => {
  const user = await createUser(db, "Remy Return");
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in with email" }).click();
  await page.getByLabel("Email").fill("someone-else@e2e.test");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByRole("button", { name: "Use another email" }).click();
  await page.getByLabel("Email").fill(user.email.toUpperCase());
  await page.getByRole("button", { name: "Email me a code" }).click();
  await codeFor(request, user.email);
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("New code sent.")).toBeVisible();
  await page.getByLabel("6-digit code").fill(await codeFor(request, user.email, 2));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your trips" })).toBeVisible();
});
