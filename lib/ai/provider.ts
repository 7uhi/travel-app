import type {
  AiSuggestionRequest,
  AiSuggestionResponse,
} from "@/lib/ai/schemas";

/**
 * Narrow typed seam between the feature and any model backend.
 *
 * A provider takes a validated request and returns untrusted output plus how
 * it failed, if it did. The feature validates `rawOutput` against
 * aiSuggestionResponseSchema before use — a provider must never be trusted
 * to return well-formed data, including the mock.
 *
 * lib/ai/select-provider.ts picks the implementation. Do not add more
 * providers without a concrete need; see docs/ai-readiness.md.
 */
export interface AiSuggestionProvider {
  /** Stable name recorded with each generation (e.g. "mock"). */
  readonly name: string;
  /**
   * The most one attempt can cost, in millionths of a US dollar. Reserved
   * before the call and kept as the cost when the real one is never learned.
   */
  readonly maxCostMicros: number;
  generate(
    request: AiSuggestionRequest,
    options: { signal: AbortSignal },
  ): Promise<AiSuggestionProviderResult>;
}

export type AiSuggestionProviderResult =
  | { ok: true; rawOutput: string; usage?: AiUsage }
  | {
      ok: false;
      error: AiProviderError;
      usage?: AiUsage;
      /** True only when the provider certainly charged nothing. */
      notBilled?: boolean;
    };

/** What one attempt really used, as reported by the provider. */
export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
}

export type AiProviderError =
  | { kind: "timeout" }
  | { kind: "rate_limited" }
  | { kind: "invalid_output" }
  | { kind: "unavailable" };
