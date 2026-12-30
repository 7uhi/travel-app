import { PrismaPg } from "@prisma/adapter-pg";
import { test as base } from "@playwright/test";
import { PrismaClient } from "../generated/prisma/client";

import { MAP_TILES_ORIGIN } from "../lib/maps";
import { DATABASE_URL, authStatePath } from "./env";
import type { SeededUser } from "./seed";
import { sessionCookie, type SessionUser } from "./session";

/**
 * - `test.use({ signedInAs: "viewer" })` signs every page in a block in as a seeded user.
 * - `signIn(user)` signs the test's page in as any user, such as one the test just created.
 * - `db` reads and writes the e2e database, for tests that need their own data.
 */
export const test = base.extend<
  { signedInAs: SeededUser | null; signIn: (user: SessionUser) => Promise<void> },
  { db: PrismaClient }
>({
  signedInAs: [null, { option: true }],
  storageState: async ({ signedInAs, storageState }, use) => {
    await use(signedInAs ? authStatePath(signedInAs) : storageState);
  },
  context: async ({ context }, use) => {
    // Place suggestions come from an outside service; tests that need some
    // route this themselves.
    await context.route("**/api/places", (route) =>
      route.fulfill({ json: { suggestions: [] } }),
    );
    // A plain background instead of the real map, except when asked for.
    if (!process.env.E2E_REAL_MAP) {
      await context.route(`${MAP_TILES_ORIGIN}/**`, (route) =>
        route.fulfill({
          json: {
            version: 8,
            sources: {},
            layers: [{ id: "land", type: "background", paint: { "background-color": "#e8e8e8" } }],
          },
        }),
      );
    }
    await use(context);
  },
  signIn: async ({ context }, use) => {
    await use(async (user) => {
      await context.addCookies([await sessionCookie(user)]);
    });
  },
  db: [
    async ({}, use) => {
      const db = new PrismaClient({
        adapter: new PrismaPg({ connectionString: DATABASE_URL }),
      });
      await use(db);
      await db.$disconnect();
    },
    { scope: "worker" },
  ],
});

export { expect } from "@playwright/test";
