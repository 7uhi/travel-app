import {
  aiAppDailyLimit,
  aiMonthlyBudgetMicros,
  aiTripDailyLimit,
  aiUserDailyLimit,
} from "@/lib/ai/config";
import { AI_CONSENT_VERSION, isTripConsentCurrent } from "@/lib/ai/consent";
import type { GenerateMeta } from "@/lib/ai/generate";
import { prisma } from "@/lib/prisma";

/**
 * Persistent limits on the AiGeneration ledger: per user, per trip, and for
 * all of Roam each UTC day, plus a monthly budget for all of Roam. Enforcement
 * is server-side only and atomic:
 *
 * - reserveAiGeneration locks the Trip row, the User row, then one app-wide
 *   advisory lock (always in that order), checks every limit, and inserts a
 *   RESERVED row holding the most the request could cost. In-flight rows
 *   count, so concurrent requests can't get past a limit together.
 * - Settlement flips the row to COMPLETED or FAILED and replaces the reserved
 *   cost with the real one. A failed request keeps its place in every limit
 *   unless it certainly cost nothing.
 *
 * Rows never contain prompts, suggestions, or notes — outcome, timing,
 * and counts only.
 */

export type QuotaScope = "user" | "trip" | "app" | "budget";

/** Any fixed number, as long as no other advisory lock in Roam uses it. */
const AI_LEDGER_LOCK = 718_290_441;

export type ReserveResult =
  | {
      ok: true;
      generationId: string;
      /** Members whose answers may be sent, as of admission. */
      agreedUserIds: string[];
    }
  | { ok: false; scope: QuotaScope | "not_member" | "not_agreed" | "disabled" };

function utcDayStart(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function utcMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function reserveAiGeneration(input: {
  tripId: string;
  userId: string;
  provider: string;
  /** The most this request can cost, retries included. */
  maxCostMicros: number;
}): Promise<ReserveResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${input.tripId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId} FOR UPDATE`;

    // Admission is defined here, under the locks: membership and consent
    // are rechecked at reservation time, not trusted from the caller's
    // earlier unlocked reads. A removal or disablement that won the Trip
    // lock blocks this request (no ledger row is created); a request
    // admitted first may finish even if consent is later withdrawn. The
    // transaction never spans the provider call itself.
    const members = await tx.tripMember.findMany({
      where: { tripId: input.tripId },
      select: { userId: true, aiAgreementVersion: true },
    });
    const membership = members.find((member) => member.userId === input.userId);
    if (!membership) return { ok: false, scope: "not_member" };
    const setting = await tx.tripAiSetting.findUnique({
      where: { tripId: input.tripId },
      select: { suggestionsEnabled: true, consentVersion: true },
    });
    if (!isTripConsentCurrent(setting)) return { ok: false, scope: "disabled" };
    if (membership.aiAgreementVersion !== AI_CONSENT_VERSION) {
      return { ok: false, scope: "not_agreed" };
    }

    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${AI_LEDGER_LOCK})::text`;
    // Read the clock only now: waiting for the locks can cross midnight.
    const now = new Date();
    const today = {
      countsTowardQuota: true,
      createdAt: { gte: utcDayStart(now) },
    };
    const userCount = await tx.aiGeneration.count({
      where: { ...today, userId: input.userId },
    });
    if (userCount >= aiUserDailyLimit()) return { ok: false, scope: "user" };
    const tripCount = await tx.aiGeneration.count({
      where: { ...today, tripId: input.tripId },
    });
    if (tripCount >= aiTripDailyLimit()) return { ok: false, scope: "trip" };
    const appCount = await tx.aiGeneration.count({ where: today });
    if (appCount >= aiAppDailyLimit()) return { ok: false, scope: "app" };
    if (input.maxCostMicros > 0) {
      const { _sum } = await tx.aiGeneration.aggregate({
        where: { createdAt: { gte: utcMonthStart(now) } },
        _sum: { costMicros: true },
      });
      const spent = _sum.costMicros ?? 0;
      if (spent + input.maxCostMicros > aiMonthlyBudgetMicros()) {
        return { ok: false, scope: "budget" };
      }
    }

    const row = await tx.aiGeneration.create({
      data: {
        tripId: input.tripId,
        userId: input.userId,
        provider: input.provider,
        status: "RESERVED",
        costMicros: input.maxCostMicros,
        createdAt: now,
      },
      select: { id: true },
    });
    return {
      ok: true,
      generationId: row.id,
      agreedUserIds: members
        .filter((member) => member.aiAgreementVersion === AI_CONSENT_VERSION)
        .map((member) => member.userId),
    };
  });
}

/**
 * Settlement is idempotent: only a RESERVED row can settle, so settling
 * twice (or after a racing settle) is a no-op rather than an error. If a
 * settle call itself fails (e.g. database unavailable), the row stays
 * RESERVED: it counts against quota until the UTC day rolls over, and its
 * maximum cost against the month's budget. The caller logs statically and a
 * later settle can still land; rows are never deleted to free quota.
 */
export async function completeAiGeneration(
  generationId: string,
  meta: GenerateMeta,
): Promise<void> {
  await prisma.aiGeneration.updateMany({
    where: { id: generationId, status: "RESERVED" },
    data: { status: "COMPLETED", ...settledFields(meta) },
  });
}

export async function failAiGeneration(
  generationId: string,
  meta: GenerateMeta,
): Promise<void> {
  await prisma.aiGeneration.updateMany({
    where: { id: generationId, status: "RESERVED" },
    data: {
      status: "FAILED",
      ...settledFields(meta),
      validationFailed: meta.validationFailed,
      countsTowardQuota: meta.billable,
    },
  });
}

function settledFields(meta: GenerateMeta) {
  return {
    attempts: meta.attempts,
    durationMs: meta.durationMs,
    costMicros: meta.costMicros,
    inputTokens: meta.inputTokens,
    outputTokens: meta.outputTokens,
    settledAt: new Date(),
  };
}

export function quotaMessage(scope: QuotaScope): string {
  switch (scope) {
    case "user":
      return "You've reached today's suggestion limit. Try again tomorrow.";
    case "trip":
      return "This trip has reached today's suggestion limit. Try again tomorrow.";
    case "app":
      return "Roam has reached today's suggestion limit. Try again tomorrow.";
    case "budget":
      return "Roam has reached this month's suggestion limit. Try again next month.";
  }
}
