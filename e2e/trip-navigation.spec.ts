import { expect, test } from "./fixtures";
import { TRIP } from "./seed";

test.use({ signedInAs: "viewer" });

const SECTIONS = [
  { tab: "Ideas", path: "/ideas", heading: "Activity ideas" },
  { tab: "Bookings", path: "/bookings", heading: "Bookings" },
  { tab: "Expenses", path: "/expenses", heading: "Expenses" },
  { tab: "Packing", path: "/packing", heading: "Packing" },
  { tab: "Preferences", path: "/preferences", heading: "Preferences" },
  { tab: "Plan", path: "", heading: "Plan" },
];

test("section links move between the trip's pages", async ({ page, isMobile }) => {
  await page.goto(`/trips/${TRIP.id}`);
  const tabs = page.getByRole("navigation", { name: "Trip sections" });

  for (const { tab, path, heading } of SECTIONS) {
    // A phone's bar has room for four; the other two are behind More.
    const behindMore = isMobile && ["Packing", "Preferences"].includes(tab);
    const more = tabs.getByRole("button", { name: "More", exact: true });
    if (behindMore) await more.click();
    await tabs.getByRole("link", { name: tab }).click();

    await expect(page).toHaveURL(`/trips/${TRIP.id}${path}`);
    // The outline shown while a page loads has a bar of its own, which goes with it.
    await expect(page.locator(".loading-outline")).toHaveCount(0);
    if (behindMore) await more.click();
    await expect(tabs.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    if (behindMore) await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { level: 2, name: heading, exact: true })).toBeVisible();
  }
});

test("the logo and tabs at the top lead out of a trip on a computer", async ({ page, isMobile }) => {
  await page.goto(`/trips/${TRIP.id}/packing`);
  const main = page.getByRole("navigation", { name: "Main" });
  if (isMobile) {
    // The way back is the arrow by the trip's name; the bar below is for its sections.
    await expect(main).toBeHidden();
    await page.getByRole("link", { name: "All trips" }).click();
  } else {
    await main.getByRole("link", { name: "Roam" }).click();
  }
  await expect(page).toHaveURL("/trips");
});
