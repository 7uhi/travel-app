import {
  BEDROCK_MODELS,
  BedrockSuggestionProvider,
  type BedrockModel,
} from "@/lib/ai/bedrock-provider";
import { MockSuggestionProvider } from "@/lib/ai/mock-provider";
import type { AiSuggestionProvider } from "@/lib/ai/provider";

/**
 * Whether a deployed Roam may send trip details to Amazon Bedrock. Keep this
 * false until the privacy policy names the provider, the consent text stops
 * describing a local mock, and trips that consented before that are asked
 * again (docs/ai-readiness.md). It is a code change on purpose, so an
 * environment variable alone can't break the policy's promise.
 */
const EXTERNAL_PROVIDER_ALLOWED_IN_PRODUCTION: boolean = false;

/**
 * The provider named by AI_SUGGESTIONS_PROVIDER: the mock when unset, or
 * "bedrock". Returns null when the choice is unknown, incomplete, or not
 * allowed yet, so a wrong setting turns suggestions off instead of quietly
 * using a different provider.
 */
export function selectSuggestionProvider(): AiSuggestionProvider | null {
  const choice = process.env.AI_SUGGESTIONS_PROVIDER?.trim() || "mock";
  if (choice === "mock") return new MockSuggestionProvider();
  if (choice !== "bedrock") return null;

  if (
    process.env.NODE_ENV === "production" &&
    !EXTERNAL_PROVIDER_ALLOWED_IN_PRODUCTION
  ) {
    return null;
  }
  const apiKey = process.env.AWS_BEARER_TOKEN_BEDROCK?.trim();
  const model = process.env.AI_BEDROCK_MODEL?.trim() || "sonnet-5.6";
  if (!apiKey || !isBedrockModel(model)) return null;
  return new BedrockSuggestionProvider({ model, apiKey });
}

function isBedrockModel(value: string): value is BedrockModel {
  return Object.hasOwn(BEDROCK_MODELS, value);
}
