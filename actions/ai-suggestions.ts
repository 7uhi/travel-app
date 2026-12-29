"use server";

import { fail, type ActionResult } from "@/lib/action-result";
import { aiMaxRetries, isAiSuggestionsEnabled } from "@/lib/ai/config";
import { isTripConsentCurrent } from "@/lib/ai/consent";
import { loadSuggestionContext } from "@/lib/ai/context";
import { generateActivitySuggestions } from "@/lib/ai/generate";
import { logSuggestionFailure } from "@/lib/ai/log";
import { prisma } from "@/lib/prisma";
import type { AiSuggestionWithConfidence } from "@/lib/ai/schemas";
import { selectSuggestionProvider } from "@/lib/ai/select-provider";
import {
  completeAiGeneration,
  failAiGeneration,
  quotaMessage,
  reserveAiGeneration,
} from "@/lib/ai/usage";
import { currentUserId } from "@/lib/session";

/**
 * Settlement must never mask the generation outcome or leak content: a
 * failed settle is logged statically (the row stays RESERVED and keeps
 * counting until UTC day rollover; settling is idempotent, so a later
 * settle can still land).
 */
async function settleSafely(settle: () => Promise<void>): Promise<void> {
  try {
    await settle();
  } catch {
    logSuggestionFailure();
  }
}

/**
 * Generates activity-idea suggestions and records quota/operational metadata.
 * Applying a suggestion calls the existing `addIdea` action (OWNER/EDITOR),
 * which re-checks authorization and validates every field. Any trip member
 * may generate; only editors may apply, consistent with the Ideas workflow.
 */
export async function suggestActivityIdeas(
  tripId: string,
): Promise<ActionResult<{ suggestions: AiSuggestionWithConfidence[] }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to view this trip.");
  if (!tripId) return fail("Trip id is required.");
  if (!isAiSuggestionsEnabled()) {
    return fail("AI suggestions are not enabled for this workspace.");
  }

  try {
    // Null covers both missing and inaccessible trips: no existence leaks.
    const context = await loadSuggestionContext(tripId, userId);
    if (!context) return fail("Trip not found.");

    // Per-trip consent: the owner must have enabled suggestions for this
    // trip (global flag alone is never enough once a provider is live).
    const setting = await prisma.tripAiSetting.findUnique({
      where: { tripId },
      select: { suggestionsEnabled: true, consentVersion: true },
    });
    if (!isTripConsentCurrent(setting)) {
      return fail(
        "AI suggestions are turned off for this trip. The owner can turn them on from Preferences.",
      );
    }

    const provider = selectSuggestionProvider();
    if (!provider) {
      logSuggestionFailure("provider_not_configured");
      return fail("Suggestions are unavailable right now. Try again later.");
    }

    // Persistent limits: one atomic reservation per request, holding the most
    // it could cost; provider retries share it.
    // Membership and consent are rechecked inside the reservation's lock
    // (admission), so unlocked reads above are only a fast path.
    const maxCostMicros = provider.maxCostMicros * (1 + aiMaxRetries());
    const reservation = await reserveAiGeneration({
      tripId,
      userId,
      provider: provider.name,
      maxCostMicros,
    });
    if (!reservation.ok) {
      if (reservation.scope === "not_member") return fail("Trip not found.");
      if (reservation.scope === "not_agreed") {
        return fail("Confirm that you're 18 or over and agree to the AI notice first.");
      }
      if (reservation.scope === "disabled") {
        return fail(
          "AI suggestions are turned off for this trip. The owner can turn them on from Preferences.",
        );
      }
      return fail(quotaMessage(reservation.scope));
    }

    const generationId = reservation.generationId;
    const startedAt = Date.now();
    try {
      // The context was read before the lock, so drop the answers of anyone
      // who has since left the trip or taken back their agreement.
      const agreed = new Set(reservation.agreedUserIds);
      const result = await generateActivitySuggestions(
        {
          ...context,
          profiles: context.profiles.filter(({ userId }) => agreed.has(userId)),
          tripPreferences: context.tripPreferences.filter(({ userId }) =>
            agreed.has(userId),
          ),
        },
        { provider },
      );
      if (!result.ok) {
        logSuggestionFailure(result.reason);
        await settleSafely(() => failAiGeneration(generationId, result.meta));
        return fail(result.error);
      }
      await settleSafely(() => completeAiGeneration(generationId, result.meta));
      return { success: true, data: { suggestions: result.suggestions } };
    } catch (error) {
      // Unexpected generation failure: the reservation must still settle
      // instead of leaking as RESERVED. What it cost is unknown, so it keeps
      // its place in the limits at the full reserved cost. Re-throw into the
      // outer handler for the generic response.
      await settleSafely(() =>
        failAiGeneration(generationId, {
          attempts: 0,
          durationMs: Date.now() - startedAt,
          validationFailed: false,
          costMicros: maxCostMicros,
          billable: true,
          inputTokens: null,
          outputTokens: null,
        }),
      );
      throw error;
    }
  } catch {
    // Never log the caught error: it can embed prompts, notes, or payloads.
    logSuggestionFailure();
    return fail("Failed to generate suggestions. Please try again.");
  }
}
