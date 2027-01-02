import { expect, it } from "vitest";

import { nextCheckIn } from "./live-updates";

it("looks for changes less often the longer a page is left alone, then stops", () => {
  const after = (minutes: number) => nextCheckIn(minutes * 60_000);
  expect(after(0)).toBe(10_000);
  expect(after(4)).toBe(10_000);
  expect(after(5)).toBe(60_000);
  expect(after(59)).toBe(60_000);
  expect(after(60)).toBeNull();
});
