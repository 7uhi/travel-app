import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";

import { AI_MAX_CONTEXT_CHARS } from "@/lib/ai/config";
import type {
  AiSuggestionProvider,
  AiSuggestionProviderResult,
  AiUsage,
} from "@/lib/ai/provider";
import type { AiSuggestionRequest } from "@/lib/ai/schemas";

/**
 * Claude through Amazon Bedrock. Chosen only by lib/ai/select-provider.ts.
 *
 * Each call to `generate` sends at most one request: the SDK's own retries are
 * off, so attempts and cost are counted in one place (lib/ai/generate.ts).
 * Nothing about the request or reply is logged or traced here.
 */

/**
 * `us.` keeps processing in AWS's US inference profile, at 10% over the global
 * price. Prices are US dollars per million tokens, which is the same number as
 * millionths of a dollar per token.
 */
export const BEDROCK_MODELS = {
  "sonnet-5.6": {
    id: "us.anthropic.claude-sonnet-5-6",
    inputPrice: 2.2,
    outputPrice: 11,
  },
  "haiku-5.5": {
    id: "us.anthropic.claude-haiku-5-5",
    inputPrice: 0.11,
    outputPrice: 0.55,
  },
} as const;

export type BedrockModel = keyof typeof BEDROCK_MODELS;

/** Same region as Roam's functions (vercel.json runs them in cle1). */
const REGION = "us-east-2";

/** Hard cap on a reply, thinking included. A normal one uses about 1,500. */
const MAX_OUTPUT_TOKENS = 4_000;

/**
 * Ceiling for the input, used to reserve money before a call. A token covers at
 * least one byte, and a character in the prompt's budget is at most three bytes
 * of UTF-8, so no prompt can exceed this. The rest is room for OUTPUT_SCHEMA
 * and what the API adds around it. A normal prompt is under 2,000 tokens.
 */
const MAX_INPUT_TOKENS = AI_MAX_CONTEXT_CHARS * 3 + 2_000;

const nullable = (type: "string" | "number") => ({
  anyOf: [{ type }, { type: "null" }],
});

/** The reply shape AWS enforces. lib/ai/schemas.ts still validates it. */
const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: nullable("string"),
          locationName: nullable("string"),
          estimatedCost: nullable("number"),
          reason: nullable("string"),
          confidence: { type: "string", enum: ["grounded", "estimated"] },
        },
        required: [
          "title",
          "description",
          "locationName",
          "estimatedCost",
          "reason",
          "confidence",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["suggestions"],
  additionalProperties: false,
};

/** Turned away before the model ran, so nothing was charged. */
const NOT_BILLED_STATUSES: readonly number[] = [401, 403, 404, 429, 503, 529];

export class BedrockSuggestionProvider implements AiSuggestionProvider {
  readonly name: string;
  readonly maxCostMicros: number;
  private readonly client: AnthropicBedrock;
  private readonly model: (typeof BEDROCK_MODELS)[BedrockModel];

  constructor(options: {
    model: BedrockModel;
    apiKey: string;
    /** Tests replace the network here. */
    fetch?: typeof fetch;
  }) {
    this.name = `bedrock/${options.model}`;
    this.model = BEDROCK_MODELS[options.model];
    this.maxCostMicros = this.cost(MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS);
    this.client = new AnthropicBedrock({
      apiKey: options.apiKey,
      awsRegion: REGION,
      maxRetries: 0,
      logLevel: "off",
      openTelemetry: false,
      ...(options.fetch && { fetch: options.fetch }),
    });
  }

  async generate(
    request: AiSuggestionRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<AiSuggestionProviderResult> {
    try {
      const message = await this.client.messages.create(
        {
          model: this.model.id,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: request.systemPrompt,
          messages: [{ role: "user", content: request.userContent }],
          output_config: {
            effort: "low",
            format: { type: "json_schema", schema: OUTPUT_SCHEMA },
          },
        },
        { signal },
      );
      const { input_tokens: inputTokens, output_tokens: outputTokens } =
        message.usage;
      const usage: AiUsage = {
        inputTokens,
        outputTokens,
        costMicros: this.cost(inputTokens, outputTokens),
      };
      // Anything else is a refusal, a reply cut off at the cap, or a reply
      // that never matched the schema.
      const text = message.content.findLast((block) => block.type === "text");
      if (message.stop_reason !== "end_turn" || !text) {
        return { ok: false, error: { kind: "invalid_output" }, usage };
      }
      return { ok: true, rawOutput: text.text, usage };
    } catch (error) {
      return failure(error, signal);
    }
  }

  private cost(inputTokens: number, outputTokens: number): number {
    return Math.ceil(
      inputTokens * this.model.inputPrice +
        outputTokens * this.model.outputPrice,
    );
  }
}

/** Keeps only the kind of failure: error messages can quote the prompt. */
function failure(
  error: unknown,
  signal: AbortSignal,
): AiSuggestionProviderResult {
  if (signal.aborted) return { ok: false, error: { kind: "timeout" } };
  const status = (error as { status?: unknown } | null)?.status;
  const notBilled =
    typeof status === "number" && NOT_BILLED_STATUSES.includes(status);
  if (status === 429) {
    return { ok: false, error: { kind: "rate_limited" }, notBilled };
  }
  // Bedrock reports a reply that never matched the schema as a 400.
  if (status === 400) return { ok: false, error: { kind: "invalid_output" } };
  return { ok: false, error: { kind: "unavailable" }, notBilled };
}
