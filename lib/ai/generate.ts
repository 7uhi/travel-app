import {
  AI_MAX_OUTPUT_CHARS,
  AI_MAX_SUGGESTIONS,
  aiMaxRetries,
  aiRequestTimeoutMs,
  isAiSuggestionsEnabled,
} from "@/lib/ai/config";
import type { SuggestionContext } from "@/lib/ai/context";
import { MockSuggestionProvider } from "@/lib/ai/mock-provider";
import { buildBudgetedAiRequest } from "@/lib/ai/prompt";
import type { AiSuggestionProvider, AiUsage } from "@/lib/ai/provider";
import {
  aiSuggestionRequestSchema,
  aiSuggestionResponseSchema,
  type AiSuggestion,
  type AiSuggestionRequest,
  type AiSuggestionWithConfidence,
} from "@/lib/ai/schemas";

/**
 * Orchestrates one suggestion generation: flag gate, request build, bounded
 * provider call with timeout and retries, and strict validation of the
 * untrusted output. Never throws for expected failures — they come back as
 * `{ ok: false }` with a user-facing message. Never logs prompts, notes, or
 * raw provider output (those may carry member content).
 */

export interface GenerateOptions {
  /** Defaults to the deterministic mock. Tests inject failure modes here. */
  provider?: AiSuggestionProvider;
  /** Consent gate for dietary/accessibility notes. Defaults to false. */
  includeSensitiveNotes?: boolean;
}

/** Why a generation failed, from a fixed list that is safe to log. */
export type GenerateFailure =
  | "disabled"
  | "too_large"
  | "timeout"
  | "rate_limited"
  | "bad_output"
  | "unavailable";

/** Privacy-safe operational metadata: outcome, timing, usage only. */
export interface GenerateMeta {
  attempts: number;
  durationMs: number;
  /** Provider output failed validation (subset of failures). */
  validationFailed: boolean;
  /** Cost of all attempts; an attempt with unknown cost counts as its maximum. */
  costMicros: number;
  /** False when every attempt certainly cost nothing. */
  billable: boolean;
  /** Totals the provider reported; null when it reported none. */
  inputTokens: number | null;
  outputTokens: number | null;
}

export type GenerateResult =
  | {
      ok: true;
      suggestions: AiSuggestionWithConfidence[];
      provider: string;
      meta: GenerateMeta;
    }
  | { ok: false; error: string; reason: GenerateFailure; meta: GenerateMeta };

const DISABLED_ERROR = "AI suggestions are not enabled for this workspace.";
const OVERLOADED_ERROR = "Suggestions are unavailable right now. Try again later.";
/** Above this, a suggested cost is noise rather than an estimate. */
const MAX_COST = 1_000_000;
const TOO_LARGE_ERROR =
  "This trip has too much context to summarize safely. Try again with fewer ideas or a shorter itinerary.";

export async function generateActivitySuggestions(
  context: SuggestionContext,
  options: GenerateOptions = {},
): Promise<GenerateResult> {
  const startedAt = Date.now();
  const spent: Pick<
    GenerateMeta,
    "costMicros" | "billable" | "inputTokens" | "outputTokens"
  > = { costMicros: 0, billable: false, inputTokens: null, outputTokens: null };
  const meta = (attempts: number, validationFailed = false): GenerateMeta => ({
    attempts,
    durationMs: Date.now() - startedAt,
    validationFailed,
    ...spent,
  });
  if (!isAiSuggestionsEnabled()) {
    return { ok: false, error: DISABLED_ERROR, reason: "disabled", meta: meta(0) };
  }

  // Budgeted structurally before rendering/validation: an oversized history
  // is omitted section-wise (constraints preserved), and only an
  // unbudgetable context fails.
  const budgeted = buildBudgetedAiRequest({
    ...context,
    includeSensitiveNotes: options.includeSensitiveNotes ?? false,
  });
  if (!budgeted) {
    return { ok: false, error: TOO_LARGE_ERROR, reason: "too_large", meta: meta(0) };
  }
  const parsed = aiSuggestionRequestSchema.safeParse(budgeted);
  if (!parsed.success) {
    return { ok: false, error: OVERLOADED_ERROR, reason: "unavailable", meta: meta(0) };
  }
  const validated = parsed.data;

  // Duplicate filtering uses the originally loaded titles, never the
  // (possibly trimmed) prompt, so omitted history still blocks repeats.
  const takenTitles = new Set(
    [
      ...context.existingIdeas.map((idea) => idea.title),
      ...context.plannedActivities,
    ].map(normalizeTitle),
  );

  const provider = options.provider ?? new MockSuggestionProvider();
  const maxRetries = aiMaxRetries();
  let attempt = 0;
  for (;;) {
    const outcome = await callOnce(provider, validated, takenTitles);
    if (outcome.usage) {
      spent.costMicros += outcome.usage.costMicros;
      spent.inputTokens = (spent.inputTokens ?? 0) + outcome.usage.inputTokens;
      spent.outputTokens = (spent.outputTokens ?? 0) + outcome.usage.outputTokens;
    } else if (!outcome.notBilled) {
      spent.costMicros += provider.maxCostMicros;
    }
    if (!outcome.notBilled) spent.billable = true;
    if (outcome.ok) {
      return {
        ok: true,
        suggestions: outcome.suggestions,
        provider: provider.name,
        meta: meta(attempt + 1),
      };
    }
    if (!isRetryable(outcome.error) || attempt >= maxRetries) {
      return {
        ok: false,
        error: toUserMessage(outcome.error),
        reason: outcome.error.kind,
        meta: meta(attempt + 1, outcome.error.kind === "bad_output"),
      };
    }
    attempt += 1;
  }
}

type AttemptOutcome = { usage?: AiUsage; notBilled?: boolean } & (
  | { ok: true; suggestions: AiSuggestionWithConfidence[] }
  | {
      ok: false;
      error: { kind: "timeout" | "rate_limited" | "bad_output" | "unavailable" };
    }
);

/**
 * One provider attempt under an independently enforced deadline. The
 * provider races a timer — not just an AbortSignal — so a provider that
 * ignores cancellation still loses at the deadline. The signal is aborted
 * as well so cooperative providers can stop work. A result that settles
 * after the deadline is ignored, and a late rejection is swallowed via the
 * attached catch so it can never surface as an unhandled rejection.
 */
async function callOnce(
  provider: AiSuggestionProvider,
  request: AiSuggestionRequest,
  takenTitles: ReadonlySet<string>,
): Promise<AttemptOutcome> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<{ timedOut: true }>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ timedOut: true });
    }, aiRequestTimeoutMs());
  });

  const attempt = (async () => provider.generate(request, { signal: controller.signal }))();
  // Late rejections (after the deadline wins) must not go unhandled.
  attempt.catch(() => {});

  try {
    const raced = await Promise.race([
      attempt.then((value) => ({ timedOut: false as const, value })),
      deadline,
    ]);
    if (raced.timedOut) return { ok: false, error: { kind: "timeout" } };

    const result = raced.value;
    const { usage } = result;
    if (!result.ok) {
      const { kind } = result.error;
      return {
        ok: false,
        error: { kind: kind === "invalid_output" ? "bad_output" : kind },
        usage,
        notBilled: result.notBilled,
      };
    }
    const badOutput = { ok: false, error: { kind: "bad_output" }, usage } as const;
    if (result.rawOutput.length > AI_MAX_OUTPUT_CHARS) return badOutput;
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.rawOutput);
    } catch {
      return badOutput;
    }
    const validated = aiSuggestionResponseSchema.safeParse(parsed);
    if (!validated.success) return badOutput;
    return {
      ok: true,
      suggestions: normalize(validated.data.suggestions, takenTitles),
      usage,
    };
  } catch {
    if (controller.signal.aborted) return { ok: false, error: { kind: "timeout" } };
    return { ok: false, error: { kind: "unavailable" } };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** A rate limit or bad output would most likely repeat, so neither is retried. */
function isRetryable(error: { kind: string }): boolean {
  return error.kind === "timeout" || error.kind === "unavailable";
}

function toUserMessage(error: { kind: string }): string {
  switch (error.kind) {
    case "timeout":
      return "Suggestions timed out. Try again in a moment.";
    case "bad_output":
      return "The suggestion service returned something unexpected. Try again.";
    case "rate_limited":
      return "Suggestions are busy right now. Try again in a few minutes.";
    default:
      return OVERLOADED_ERROR;
  }
}

/** The idea form's own rules: a positive amount with at most two decimals. */
function usableCost(cost: number | null | undefined): number | null {
  if (cost == null || cost <= 0 || cost > MAX_COST) return null;
  return Math.round(cost * 100) / 100;
}

export function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Trims, drops empties, caps the rendered count, attaches estimate status,
 * and removes duplicates. Duplicates are checked against the originally
 * loaded existing/planned titles (post-validation, independent of prompt
 * budgeting) and against earlier suggestions in the same output. Missing
 * confidence is conservatively "estimated", and an unusable cost is dropped.
 */
function normalize(
  suggestions: AiSuggestion[],
  takenTitles: ReadonlySet<string>,
): AiSuggestionWithConfidence[] {
  const seen = new Set<string>(takenTitles);
  return suggestions
    .map((suggestion) => ({
      ...suggestion,
      title: suggestion.title.trim(),
      description: suggestion.description?.trim() || null,
      locationName: suggestion.locationName?.trim() || null,
      reason: suggestion.reason?.trim() || null,
      estimatedCost: usableCost(suggestion.estimatedCost),
      confidence: suggestion.confidence ?? ("estimated" as const),
    }))
    .filter((suggestion) => {
      if (suggestion.title.length === 0) return false;
      const key = normalizeTitle(suggestion.title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, AI_MAX_SUGGESTIONS);
}
