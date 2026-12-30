import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

test.use({ signedInAs: "owner", colorScheme: "light" });

const WHITE = "rgb(255, 255, 255)";
const NAVY = "rgb(20, 29, 51)";

const background = (page: Page) => expect(page.locator("body"));
/** The first one counts: it colors the phone's status bar. */
const statusBar = (page: Page) => page.locator('meta[name="theme-color"]').first();

test("light or dark can be picked on the account page, and stays picked", async ({ page }) => {
  await page.goto("/account");
  await expect(page.getByRole("radio", { name: "Automatic" })).toBeChecked();
  await background(page).toHaveCSS("background-color", WHITE);

  await page.getByRole("radio", { name: "Dark" }).check();
  await background(page).toHaveCSS("background-color", NAVY);
  await expect(statusBar(page)).toHaveAttribute("content", "#141d33");

  // On other pages too, static ones included, from the first thing drawn.
  await page.goto("/privacy");
  await background(page).toHaveCSS("background-color", NAVY);
  await page.goto("/account");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

  // It wins over the device, until it's back to automatic.
  await page.getByRole("radio", { name: "Light" }).check();
  await page.emulateMedia({ colorScheme: "dark" });
  await background(page).toHaveCSS("background-color", WHITE);
  await page.getByRole("radio", { name: "Automatic" }).check();
  await background(page).toHaveCSS("background-color", NAVY);
  await expect(statusBar(page)).toHaveAttribute("content", "#141d33");
  await page.emulateMedia({ colorScheme: "light" });
  await background(page).toHaveCSS("background-color", WHITE);
});

test("the colors are right without waiting for the app to start", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.addInitScript(() => localStorage.setItem("roam.theme", "dark"));
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.goto("/account");
  await background(page).toHaveCSS("background-color", NAVY);

  await page.unroute("**/_next/static/**/*.js");
  errors.length = 0;
  await page.goto("/account");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  expect(errors).toEqual([]);
});
