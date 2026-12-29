/**
 * Feature flag and safety bounds for AI suggestion generation.
 *
 * The feature is off by default, and when on it uses the deterministic mock —
 * no credentials, no network, no paid calls — unless a real provider is
 * chosen in lib/ai/select-provider.ts. See docs/ai-readiness.md.
 */

export const AI_PROMPT_VERSION = "activity-suggestions/v2";

/**
 * Strict integer env parsing. Accepts only an optional sign + digits after
 * trimming (so "0" is a real value, while "", "1.5", "1e3", and "abc" are
 * not), then range-checks. Anything unset or malformed falls back to the
 * documented default — a typo can never silently widen a safety bound.
 */
function readInt(
  name: string,
  fallback: number,
  range: { min: number; max: number },
): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed)) return fallback;
  if (parsed < range.min || parsed > range.max) return fallback;
  return parsed;
}

/** True only when explicitly enabled — any other value (or unset) is off. */
export function isAiSuggestionsEnabled(): boolean {
  return process.env.AI_SUGGESTIONS_ENABLED === "1";
}

/**
 * Wall-clock budget per provider attempt, in milliseconds. A model that thinks
 * before answering needs far longer than a lookup, and AWS may take up to 90 s
 * to prepare the reply format the first time. Vercel allows 300 s.
 */
export function aiRequestTimeoutMs(): number {
  return readInt("AI_SUGGEST_TIMEOUT_MS", 120_000, { min: 10, max: 120_000 });
}

/**
 * Retries after the first failed attempt. The default (0) means one click is
 * at most one paid request. Out-of-range or malformed values fall back to it;
 * the hard ceiling is 2 by design.
 */
export function aiMaxRetries(): number {
  return readInt("AI_SUGGEST_MAX_RETRIES", 0, { min: 0, max: 2 });
}

/** Max generations per user per UTC day (see countsTowardQuota). */
export function aiUserDailyLimit(): number {
  return readInt("AI_SUGGEST_USER_DAILY_LIMIT", 10, { min: 1, max: 10_000 });
}

/** Max generations per trip per UTC day. */
export function aiTripDailyLimit(): number {
  return readInt("AI_SUGGEST_TRIP_DAILY_LIMIT", 20, { min: 1, max: 10_000 });
}

/** Max generations across all of Roam per UTC day. */
export function aiAppDailyLimit(): number {
  return readInt("AI_SUGGEST_APP_DAILY_LIMIT", 50, { min: 1, max: 100_000 });
}

/**
 * Most that all of Roam may spend per UTC calendar month, in millionths of a
 * US dollar (configured in cents, default $20). Roam enforces this itself:
 * AWS keeps charging once credits run out.
 */
export function aiMonthlyBudgetMicros(): number {
  const cents = readInt("AI_SUGGEST_MONTHLY_BUDGET_CENTS", 2_000, {
    min: 0,
    max: 100_000,
  });
  return cents * 10_000;
}

/**
 * Input budget: the maximum total length, in JS string characters (UTF-16
 * code units), of `systemPrompt + userContent` sent to the provider.
 * System instructions always fit; user content is then trimmed
 * oldest-history-first (planned activities, then existing ideas) until it
 * fits, and generation fails safe if the required group constraints alone
 * exceed the budget. See lib/ai/prompt.ts for the trimming order.
 */
export const AI_MAX_CONTEXT_CHARS = 6_000;

/**
 * Schema ceiling for user content before budgeting. Larger than the input
 * budget on purpose: budgeting (which preserves constraints) runs before
 * validation, so an oversized-but-budgetable context is trimmed instead of
 * rejected. Content beyond this cannot be budgeted and is refused.
 */
export const AI_MAX_RAW_USER_CONTENT_CHARS = 50_000;

/** Upper bound on characters of raw provider output accepted for parsing. */
export const AI_MAX_OUTPUT_CHARS = 8_000;

/** Upper bound on suggestions returned per generation. */
export const AI_MAX_SUGGESTIONS = 6;

/** Suggestions older than this are never served from a cache. */
export const AI_SUGGESTION_TTL_MS = 5 * 60 * 1_000;
