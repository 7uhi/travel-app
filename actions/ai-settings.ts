"use server";

import { revalidatePath } from "next/cache";

import { fail, type ActionResult } from "@/lib/action-result";
import { AI_CONSENT_VERSION, isTripConsentCurrent } from "@/lib/ai/consent";
import { prisma } from "@/lib/prisma";
import type { Tx } from "@/lib/membership";
import { idSchema, parseInput } from "@/lib/schemas";
import { currentUserId } from "@/lib/session";

export interface TripAiSettingView {
  /** On, under the current disclosure. */
  suggestionsEnabled: boolean;
  /** The viewer owns the trip and may change the setting. */
  canManage: boolean;
  /** Who enabled it (display name), when enabled. */
  enabledByName: string | null;
  /** It was turned on under an older disclosure, so the owner must agree again. */
  needsNewConsent: boolean;
  /** The viewer confirmed they're 18+ and that their answers may be included. */
  youAgreed: boolean;
  /** Members whose answers are left out because they haven't agreed. */
  membersNotIncluded: number;
}

const CONFIRM_REQUIRED =
  "Please confirm that you understand what would be shared before enabling.";
const AGREEMENT_REQUIRED =
  "Please confirm that you're 18 or over and that your answers can be included.";

/**
 * The trip's AI suggestion setting as any member may see it. Owners manage
 * it; everyone else just learns whether suggestions are on. Missing and
 * inaccessible trips answer identically.
 */
export async function getTripAiSetting(
  tripId: string,
): Promise<ActionResult<TripAiSettingView>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (!parseInput(idSchema, tripId)) return fail("Trip not found.");

  try {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, members: { some: { userId } } },
      select: {
        members: { select: { userId: true, role: true, aiAgreementVersion: true } },
        aiSetting: {
          select: {
            suggestionsEnabled: true,
            enabledById: true,
            consentVersion: true,
          },
        },
      },
    });
    if (!trip) return fail("Trip not found.");

    const on = isTripConsentCurrent(trip.aiSetting);
    const me = trip.members.find((member) => member.userId === userId);
    const agreed = trip.members.filter(
      (member) => member.aiAgreementVersion === AI_CONSENT_VERSION,
    );

    let enabledByName: string | null = null;
    if (on && trip.aiSetting?.enabledById) {
      const enabler = await prisma.user.findUnique({
        where: { id: trip.aiSetting.enabledById },
        select: { name: true },
      });
      enabledByName = enabler?.name ?? null;
    }

    return {
      success: true,
      data: {
        suggestionsEnabled: on,
        canManage: me?.role === "OWNER",
        enabledByName,
        needsNewConsent: !on && (trip.aiSetting?.suggestionsEnabled ?? false),
        youAgreed: me !== undefined && agreed.includes(me),
        membersNotIncluded: trip.members.length - agreed.length,
      },
    };
  } catch {
    return fail("Failed to load AI settings. Please try again.");
  }
}

/**
 * Enables or disables AI suggestions for a trip. OWNER only. Enabling is
 * the consent moment: the caller must explicitly confirm the disclosure
 * (what trip information a provider would receive; dietary/accessibility
 * notes are always excluded and are not part of this consent). The same
 * confirmation covers the owner's own answers and age (18+). Disabling
 * needs no confirmation and keeps the consent record for audit.
 */
export async function setTripAiSuggestions(
  tripId: string,
  enabled: boolean,
  confirmed: boolean,
): Promise<ActionResult<{ suggestionsEnabled: boolean }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to manage this trip.");
  if (!parseInput(idSchema, tripId)) return fail("Trip not found.");
  if (typeof enabled !== "boolean" || typeof confirmed !== "boolean") {
    return fail("That request wasn't in the expected format.");
  }
  if (enabled && !confirmed) return fail(CONFIRM_REQUIRED);

  try {
    // Serialized with ownership changes: the Trip lock is held while
    // ownership is rechecked and the setting is written, so a queued
    // transfer that finishes first revokes the former owner's authority
    // before their settings change can land.
    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${tripId} FOR UPDATE`;
      const membership = await tx.tripMember.findUnique({
        where: { userId_tripId: { userId, tripId } },
        select: { role: true },
      });
      if (!membership) return { error: "Trip not found." };
      if (membership.role !== "OWNER") {
        return { error: "Only the trip owner can change AI settings." };
      }

      await tx.tripAiSetting.upsert({
        where: { tripId },
        create: {
          tripId,
          suggestionsEnabled: enabled,
          enabledById: enabled ? userId : null,
          enabledAt: enabled ? new Date() : null,
          consentVersion: enabled ? AI_CONSENT_VERSION : 0,
        },
        update: enabled
          ? {
              suggestionsEnabled: true,
              enabledById: userId,
              enabledAt: new Date(),
              consentVersion: AI_CONSENT_VERSION,
            }
          : { suggestionsEnabled: false },
      });
      if (enabled) await recordAgreement(tx, tripId, userId, true);
      return null;
    });
    if (outcome) return fail(outcome.error);

    revalidatePath(`/trips/${tripId}/preferences`);
    revalidatePath(`/trips/${tripId}/ideas`);
    return { success: true, data: { suggestionsEnabled: enabled } };
  } catch {
    return fail("Failed to update AI settings. Please try again.");
  }
}

/**
 * A member's own choice on this trip: whether they confirm they're 18 or over
 * and let their travel profile and trip answers into AI suggestions. Without
 * it their answers are left out and they can't ask for suggestions. Taking it
 * back needs no confirmation.
 */
export async function setMyAiAgreement(
  tripId: string,
  agree: boolean,
  confirmed: boolean,
): Promise<ActionResult<{ youAgreed: boolean }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (!parseInput(idSchema, tripId)) return fail("Trip not found.");
  if (typeof agree !== "boolean" || typeof confirmed !== "boolean") {
    return fail("That request wasn't in the expected format.");
  }
  if (agree && !confirmed) return fail(AGREEMENT_REQUIRED);

  try {
    const error = await prisma.$transaction(async (tx) => {
      // Same lock as turning the feature on or off and as admission.
      await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${tripId} FOR UPDATE`;
      const membership = await tx.tripMember.findUnique({
        where: { userId_tripId: { userId, tripId } },
        select: { trip: { select: { aiSetting: true } } },
      });
      if (!membership) return "Trip not found.";
      if (agree && !isTripConsentCurrent(membership.trip.aiSetting)) {
        return "AI suggestions are turned off for this trip.";
      }
      await recordAgreement(tx, tripId, userId, agree);
      return null;
    });
    if (error) return fail(error);

    revalidatePath(`/trips/${tripId}/preferences`);
    revalidatePath(`/trips/${tripId}/ideas`);
    return { success: true, data: { youAgreed: agree } };
  } catch {
    return fail("Failed to save your choice. Please try again.");
  }
}

async function recordAgreement(
  tx: Tx,
  tripId: string,
  userId: string,
  agree: boolean,
): Promise<void> {
  await tx.tripMember.update({
    where: { userId_tripId: { userId, tripId } },
    data: {
      aiAgreementVersion: agree ? AI_CONSENT_VERSION : 0,
      aiAgreedAt: agree ? new Date() : null,
    },
  });
}
