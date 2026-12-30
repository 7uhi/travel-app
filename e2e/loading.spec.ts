import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { TRIP } from "./seed";

test.use({ signedInAs: "owner" });

/** Holds back the next pages, but not what the app fetches ahead of a tap. */
async function holdPages(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (headers.rsc && !headers["next-router-prefetch"]) await released;
    await route.fallback();
  });
  return release;
}

test("a tap shows an outline of the next page right away", async ({ page }) => {
  await page.goto("/trips");
  await page.waitForLoadState("networkidle");
  let release = await holdPages(page);

  await page.getByRole("link", { name: new RegExp(TRIP.title) }).click();
  const sections = page.getByRole("navigation", { name: "Trip sections" });
  await expect(sections.getByRole("link", { name: "Plan" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("status").filter({ hasText: "Loading" })).toBeAttached();
  release();
  await expect(page.getByRole("heading", { level: 1, name: TRIP.title })).toBeVisible();
  await expect(page.getByText("Loading…")).toHaveCount(0);

  // Between a trip's sections, its name stays where it is.
  await page.waitForLoadState("networkidle");
  const name = page.getByRole("heading", { level: 1, name: TRIP.title });
  const position = async () => {
    const { x, y } = (await name.boundingBox())!;
    return { x, y };
  };
  const before = await position();
  release = await holdPages(page);
  await sections.getByRole("link", { name: "Bookings" }).click();
  await expect(page.getByText("Loading…")).toBeAttached();
  await expect(sections.getByRole("link", { name: "Bookings" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(await position()).toEqual(before);
  release();
  await expect(page.getByRole("button", { name: "Add booking" })).toBeVisible();
});

test("fetching a page ahead of a tap leaves the session cookie alone", async ({ page }) => {
  // Renewing it would sign someone back in if they had just signed out.
  const ahead = page.waitForResponse(
    (response) => Boolean(response.request().headers()["next-router-prefetch"]) && response.ok(),
  );
  await page.goto("/account");
  expect(await (await ahead).headerValue("set-cookie")).toBeNull();
});
