import type { GenerateFailure } from "@/lib/ai/generate";

/**
 * Privacy-safe failure logging for the suggestion feature. Prompts, notes,
 * provider payloads, and raw error messages can all carry member content,
 * so the only thing ever logged is a static message plus a code from a fixed
 * list — never the caught error itself.
 */
export function logSuggestionFailure(
  code: GenerateFailure | "generation_failed" | "provider_not_configured" = "generation_failed",
): void {
  console.error("suggestActivityIdeas failed", { code });
}
