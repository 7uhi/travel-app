import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { TRIP } from "./seed";

test.use({ signedInAs: "owner" });

const tripPath = `/trips/${TRIP.id}`;
const PAGES = [
  "/preview",
  "/account",
  "/trips",
  "/profile",
  "/onboarding",
  tripPath,
  `${tripPath}/map`,
  `${tripPath}/expenses`,
  `${tripPath}/preferences`,
];

/** Text whose color is under 4.5:1 against the backgrounds behind it. */
function faintText(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    // Painting the colors lets the browser resolve transparency and any format.
    const luminance = (colors: string[]) => {
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    const faint = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      const element = walker.currentNode.parentElement;
      if (!text || !element?.checkVisibility() || element.closest(".sr-only, :disabled")) continue;
      const backgrounds: string[] = [];
      for (let el: Element | null = element; el; el = el.parentElement) {
        backgrounds.unshift(getComputedStyle(el).backgroundColor);
      }
      const behind = luminance(backgrounds);
      const front = luminance([...backgrounds, getComputedStyle(element).color]);
      const ratio = (Math.max(behind, front) + 0.05) / (Math.min(behind, front) + 0.05);
      if (ratio < 4.5) faint.add(`${ratio.toFixed(2)}: ${text.slice(0, 40)}`);
    }
    return [...faint];
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`text stands out from its background in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading").first()).toBeVisible();
      expect(await faintText(page), path).toEqual([]);
    }
    // The browser's own controls and the page itself switch too.
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      colorScheme === "dark" ? "rgb(20, 29, 51)" : "rgb(255, 255, 255)",
    );
  });
}
