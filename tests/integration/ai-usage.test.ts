import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { suggestActivityIdeas } from "@/actions/ai-suggestions";
import type { GenerateMeta } from "@/lib/ai/generate";
import {
  completeAiGeneration,
  failAiGeneration,
  reserveAiGeneration,
} from "@/lib/ai/usage";
import { AI_CONSENT_VERSION } from "@/lib/ai/consent";
import { prisma } from "@/lib/prisma";

import { enableAi, seedTripWithRoles, seedUser } from "./factories";
import { actAs, holdOpen, untilBlocked } from "./helpers";

const LIMIT_KEYS = [
  "AI_SUGGESTIONS_ENABLED",
  "AI_SUGGEST_USER_DAILY_LIMIT",
  "AI_SUGGEST_TRIP_DAILY_LIMIT",
  "AI_SUGGEST_APP_DAILY_LIMIT",
  "AI_SUGGEST_MONTHLY_BUDGET_CENTS",
  "AI_SUGGESTIONS_PROVIDER",
] as const;

beforeEach(() => {
  process.env.AI_SUGGESTIONS_ENABLED = "1";
});

afterEach(() => {
  for (const key of LIMIT_KEYS) delete process.env[key];
});

/** What a generation reports about itself; tests override what matters. */
const meta = (overrides: Partial<GenerateMeta> = {}): GenerateMeta => ({
  attempts: 1,
  durationMs: 40,
  validationFailed: false,
  costMicros: 0,
  billable: true,
  inputTokens: null,
  outputTokens: null,
  ...overrides,
});

async function ledger(tripId: string) {
  return prisma.aiGeneration.findMany({
    where: { tripId },
    orderBy: { createdAt: "asc" },
    select: { status: true, attempts: true, validationFailed: true, provider: true },
  });
}

describe("suggestActivityIdeas quota accounting", () => {
  it("records a completed generation with attempts and provider metadata", async () => {
    const seed = await seedTripWithRoles();
    await enableAi(seed.trip.id, seed.owner.id);
    actAs(seed.viewer.id);

    const result = await suggestActivityIdeas(seed.trip.id);
    expect(result.success).toBe(true);

    const rows = await ledger(seed.trip.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "COMPLETED",
      provider: "mock",
      validationFailed: false,
    });
    expect(rows[0].attempts).toBeGreaterThanOrEqual(1);
    expect(
      Object.keys(rows[0]).sort(),
    ).toEqual(["attempts", "provider", "status", "validationFailed"]);
  });

  it("enforces the per-trip daily limit with a clear message", async () => {
    process.env.AI_SUGGEST_TRIP_DAILY_LIMIT = "1";
    const seed = await seedTripWithRoles();
    await enableAi(seed.trip.id, seed.owner.id);
    actAs(seed.viewer.id);

    expect((await suggestActivityIdeas(seed.trip.id)).success).toBe(true);
    expect(await suggestActivityIdeas(seed.trip.id)).toEqual({
      success: false,
      error: "This trip has reached today's suggestion limit. Try again tomorrow.",
    });
    expect(await ledger(seed.trip.id)).toHaveLength(1);
  });

  it("enforces the per-user daily limit across trips", async () => {
    process.env.AI_SUGGEST_USER_DAILY_LIMIT = "1";
    const first = await seedTripWithRoles();
    const second = await seedTripWithRoles();
    await enableAi(first.trip.id, first.owner.id);
    await enableAi(second.trip.id, second.owner.id);
    // Same viewer generates on both trips; only the first may succeed.
    await prisma.tripMember.create({
      data: {
        tripId: second.trip.id,
        userId: first.viewer.id,
        role: "VIEWER",
        aiAgreementVersion: AI_CONSENT_VERSION,
      },
    });
    actAs(first.viewer.id);

    expect((await suggestActivityIdeas(first.trip.id)).success).toBe(true);
    expect(await suggestActivityIdeas(second.trip.id)).toEqual({
      success: false,
      error: "You've reached today's suggestion limit. Try again tomorrow.",
    });
  });
});

describe("reserveAiGeneration", () => {
  it("counts in-flight reservations so concurrent requests cannot bypass the limit", async () => {
    process.env.AI_SUGGEST_TRIP_DAILY_LIMIT = "1";
    const seed = await seedTripWithRoles();
    await enableAi(seed.trip.id, seed.owner.id);
    const other = await seedUser({ name: "Second Generator" });
    await prisma.tripMember.create({
      data: {
        tripId: seed.trip.id,
        userId: other.id,
        role: "VIEWER",
        aiAgreementVersion: AI_CONSENT_VERSION,
      },
    });

    const commit = await holdOpen(
      (tx) =>
        tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${seed.trip.id} FOR UPDATE`,
    );
    const first = reserveAiGeneration({
      tripId: seed.trip.id,
      userId: seed.viewer.id,
      provider: "mock", maxCostMicros: 0,
    });
    await untilBlocked(1, first);
    const second = reserveAiGeneration({
      tripId: seed.trip.id,
      userId: other.id,
      provider: "mock", maxCostMicros: 0,
    });
    await untilBlocked(2, second);
    await commit();

    expect(await first).toMatchObject({ ok: true });
    expect(await second).toEqual({ ok: false, scope: "trip" });
  });

  it.each([
    { billable: true, slot: "keeps" },
    { billable: false, slot: "frees" },
  ])("a failure with billable=$billable $slot its slot", async ({ billable }) => {
    process.env.AI_SUGGEST_TRIP_DAILY_LIMIT = "1";
    const seed = await seedTripWithRoles();
    await enableAi(seed.trip.id, seed.owner.id);
    const reserve = () =>
      reserveAiGeneration({
        tripId: seed.trip.id,
        userId: seed.viewer.id,
        provider: "mock",
        maxCostMicros: 0,
      });

    const reserved = await reserve();
    if (!reserved.ok) throw new Error("reservation should succeed");
    await failAiGeneration(
      reserved.generationId,
      meta({ billable, validationFailed: billable }),
    );

    expect(await reserve()).toMatchObject(
      billable ? { ok: false, scope: "trip" } : { ok: true },
    );
    expect((await ledger(seed.trip.id))[0]).toMatchObject({
      status: "FAILED",
      validationFailed: billable,
    });
  });

  it("consumes quota on completion", async () => {
    process.env.AI_SUGGEST_USER_DAILY_LIMIT = "1";
    const seed = await seedTripWithRoles();
    await enableAi(seed.trip.id, seed.owner.id);

    const reserved = await reserveAiGeneration({
      tripId: seed.trip.id,
      userId: seed.viewer.id,
      provider: "mock", maxCostMicros: 0,
    });
    if (!reserved.ok) throw new Error("reservation should succeed");
    await completeAiGeneration(reserved.generationId, meta({
      attempts: 1,
      durationMs: 40,
    }));

    expect(
      await reserveAiGeneration({
        tripId: seed.trip.id,
        userId: seed.viewer.id,
        provider: "mock", maxCostMicros: 0,
      }),
    ).toEqual({ ok: false, scope: "user" });
  });

  it.each(["COMPLETED", "FAILED"] as const)(
    "does not overwrite a %s settlement with repeated or conflicting callbacks",
    async (status) => {
      const seed = await seedTripWithRoles();
      await enableAi(seed.trip.id, seed.owner.id);
      const reserved = await reserveAiGeneration({
        tripId: seed.trip.id, userId: seed.viewer.id, provider: "mock", maxCostMicros: 0,
      });
      if (!reserved.ok) throw new Error("reservation should succeed");
      if (status === "COMPLETED") {
        await completeAiGeneration(reserved.generationId, meta({ attempts: 1, durationMs: 40 }));
      } else {
        await failAiGeneration(reserved.generationId, meta({
          attempts: 2, durationMs: 80, validationFailed: true,
        }));
      }
      const settled = await prisma.aiGeneration.findUniqueOrThrow({
        where: { id: reserved.generationId },
      });

      await completeAiGeneration(reserved.generationId, meta({ attempts: 3, durationMs: 120 }));
      await failAiGeneration(reserved.generationId, meta({
        attempts: 3, durationMs: 120, validationFailed: false,
      }));
      expect(await prisma.aiGeneration.findUniqueOrThrow({
        where: { id: reserved.generationId },
      })).toEqual(settled);
    },
  );
});

describe("limits across all of Roam", () => {
  /** A trip with AI on, and a way to reserve on it as its viewer. */
  async function seedReserver(maxCostMicros: number) {
    const seed = await seedTripWithRoles();
    await enableAi(seed.trip.id, seed.owner.id);
    return {
      ...seed,
      reserve: () =>
        reserveAiGeneration({
          tripId: seed.trip.id,
          userId: seed.viewer.id,
          provider: "metered",
          maxCostMicros,
        }),
    };
  }

  it("enforces the app-wide daily limit across trips and users", async () => {
    process.env.AI_SUGGEST_APP_DAILY_LIMIT = "1";
    const first = await seedReserver(0);
    const second = await seedReserver(0);

    expect((await first.reserve()).ok).toBe(true);
    expect(await second.reserve()).toEqual({ ok: false, scope: "app" });

    actAs(second.viewer.id);
    expect(await suggestActivityIdeas(second.trip.id)).toEqual({
      success: false,
      error: "Roam has reached today's suggestion limit. Try again tomorrow.",
    });
  });

  it("holds the full cost while a request runs, then only the real cost", async () => {
    process.env.AI_SUGGEST_MONTHLY_BUDGET_CENTS = "1"; // 10,000 micros
    const { reserve } = await seedReserver(6_000);

    const first = await reserve();
    if (!first.ok) throw new Error("reservation should succeed");
    expect(await reserve()).toEqual({ ok: false, scope: "budget" });

    await completeAiGeneration(
      first.generationId,
      meta({ costMicros: 1_500, inputTokens: 100, outputTokens: 200 }),
    );
    expect(
      await prisma.aiGeneration.findUniqueOrThrow({
        where: { id: first.generationId },
      }),
    ).toMatchObject({ costMicros: 1_500, inputTokens: 100, outputTokens: 200 });
    expect((await reserve()).ok).toBe(true);
  });

  it("counts failed requests, but not last month's, against the budget", async () => {
    process.env.AI_SUGGEST_MONTHLY_BUDGET_CENTS = "1";
    const { reserve } = await seedReserver(6_000);
    const failed = await reserve();
    if (!failed.ok) throw new Error("reservation should succeed");
    await failAiGeneration(failed.generationId, meta({ costMicros: 6_000 }));
    expect(await reserve()).toEqual({ ok: false, scope: "budget" });

    const now = new Date();
    await prisma.aiGeneration.updateMany({
      data: {
        createdAt: new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 1,
        ),
      },
    });
    expect((await reserve()).ok).toBe(true);
  });

  it("lets only one of two simultaneous requests take the last of the budget", async () => {
    process.env.AI_SUGGEST_MONTHLY_BUDGET_CENTS = "1";
    const first = await seedReserver(6_000);
    const second = await seedReserver(6_000);
    // Different trips and users, so only the app-wide lock can serialize them.
    const commit = await holdOpen(
      (tx) => tx.$queryRaw`SELECT pg_advisory_xact_lock(718290441)::text`,
    );
    const racing = [first.reserve()];
    await untilBlocked(1, racing[0]);
    racing.push(second.reserve());
    await untilBlocked(2, racing[1]);
    await commit();

    const results = await Promise.all(racing);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, scope: "budget" });
  });

  it("deleting a trip doesn't give back the user's quota or the money", async () => {
    process.env.AI_SUGGEST_USER_DAILY_LIMIT = "1";
    const { trip, viewer, reserve } = await seedReserver(6_000);
    expect((await reserve()).ok).toBe(true);
    await prisma.trip.delete({ where: { id: trip.id } });

    expect(await prisma.aiGeneration.findMany()).toMatchObject([
      { tripId: null, userId: viewer.id, costMicros: 6_000 },
    ]);
    const other = await seedTripWithRoles();
    await enableAi(other.trip.id, other.owner.id);
    await prisma.tripMember.create({
      data: {
        tripId: other.trip.id,
        userId: viewer.id,
        role: "VIEWER",
        aiAgreementVersion: AI_CONSENT_VERSION,
      },
    });
    expect(
      await reserveAiGeneration({
        tripId: other.trip.id,
        userId: viewer.id,
        provider: "metered",
        maxCostMicros: 0,
      }),
    ).toEqual({ ok: false, scope: "user" });
  });

  it("refuses without recording anything when the provider is misconfigured", async () => {
    process.env.AI_SUGGESTIONS_PROVIDER = "typo";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { trip, viewer } = await seedReserver(0);
    actAs(viewer.id);
    expect(await suggestActivityIdeas(trip.id)).toEqual({
      success: false,
      error: "Suggestions are unavailable right now. Try again later.",
    });
    expect(log).toHaveBeenCalledWith("suggestActivityIdeas failed", {
      code: "provider_not_configured",
    });
    log.mockRestore();
    expect(await prisma.aiGeneration.count()).toBe(0);
  });
});
