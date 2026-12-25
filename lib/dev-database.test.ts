import { describe, expect, it } from "vitest";

import { assertSafeDevDatabase } from "@/lib/dev-database";

const REMOTE = "postgresql://app:s3cret@db.example.com:6543/postgres";
const check = (DATABASE_URL?: string, extra = {}) => () =>
  assertSafeDevDatabase({ NODE_ENV: "development", DATABASE_URL, ...extra });

describe("assertSafeDevDatabase", () => {
  it.each([
    undefined,
    "postgresql://me@localhost:5432/travel_app",
    "postgresql://me@127.0.0.1/travel_app",
    "postgresql://me@[::1]:5432/travel_app",
    "postgresql://me@localhost/travel_app?host=/tmp",
  ])("allows %s in development", (url) => {
    expect(check(url)).not.toThrow();
  });

  it("refuses a remote database without printing its password", () => {
    expect(check(REMOTE)).toThrow(/another machine/);
    expect(check(REMOTE)).not.toThrow(/s3cret/);
    expect(check("postgresql://me@localhost/x?host=db.example.com")).toThrow();
  });

  it("allows a remote database in production or when overridden", () => {
    expect(check(REMOTE, { NODE_ENV: "production" })).not.toThrow();
    expect(check(REMOTE, { ALLOW_REMOTE_DATABASE: "1" })).not.toThrow();
  });
});
