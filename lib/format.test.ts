import { describe, expect, it } from "vitest";

import { formatDateRange } from "@/lib/format";

describe("formatDateRange", () => {
  it("uses only plain spaces, so server and browser text match", () => {
    expect(formatDateRange("2027-02-28", "2027-03-04")).toBe("Feb 28 – Mar 4, 2027");
    expect(formatDateRange("2027-03-01", "2027-03-05")).toBe("Mar 1 – 5, 2027");
    expect(formatDateRange("2026-12-26", "2026-12-26")).toBe("Dec 26, 2026");
  });
});
