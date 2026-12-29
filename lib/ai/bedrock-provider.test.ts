import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BedrockSuggestionProvider } from "@/lib/ai/bedrock-provider";
import { MockSuggestionProvider } from "@/lib/ai/mock-provider";
import { selectSuggestionProvider } from "@/lib/ai/select-provider";
import { aiSuggestionResponseSchema } from "@/lib/ai/schemas";

const request = {
  promptVersion: "test/v1",
  systemPrompt: "Suggest ideas.",
  userContent: "PRIVATE-NOTE",
};
const suggestion = {
  title: "Tile museum",
  description: null,
  locationName: "Lisbon",
  estimatedCost: 10,
  reason: "Fits the art lovers.",
  confidence: "estimated",
};
const rawOutput = JSON.stringify({ suggestions: [suggestion] });

function reply(overrides: object = {}) {
  return Response.json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "test",
    stop_reason: "end_turn",
    stop_sequence: null,
    content: [
      { type: "thinking", thinking: "", signature: "sig" },
      { type: "text", text: rawOutput },
    ],
    usage: { input_tokens: 1_000, output_tokens: 1_500 },
    ...overrides,
  });
}

function errorReply(status: number) {
  return Response.json(
    { message: "error quoting PRIVATE-NOTE" },
    { status },
  );
}

/** Runs one request with the network replaced by `respond`. */
async function run(
  respond: (init: RequestInit) => Response | Promise<Response>,
  signal = new AbortController().signal,
) {
  const fetch = vi.fn(async (_url: unknown, init?: RequestInit) =>
    respond(init ?? {}),
  );
  const provider = new BedrockSuggestionProvider({
    model: "sonnet-5.6",
    apiKey: "test-key",
    fetch: fetch as typeof globalThis.fetch,
  });
  return { provider, fetch, result: await provider.generate(request, { signal }) };
}

describe("BedrockSuggestionProvider", () => {
  it("sends one bounded request to the US profile and returns the text and cost", async () => {
    const { fetch, provider, result } = await run(() => reply());

    expect(result).toEqual({
      ok: true,
      rawOutput,
      // 1,000 × $2.20 + 1,500 × $11 per million tokens
      usage: { inputTokens: 1_000, outputTokens: 1_500, costMicros: 18_700 },
    });
    expect(aiSuggestionResponseSchema.safeParse(JSON.parse(rawOutput)).success).toBe(true);
    // 20,000 tokens in and 4,000 out
    expect(provider.maxCostMicros).toBe(88_000);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe(
      "https://bedrock-runtime.us-east-2.amazonaws.com/model/us.anthropic.claude-sonnet-5-6/invoke",
    );
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-key");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      max_tokens: 4_000,
      system: "Suggest ideas.",
      messages: [{ role: "user", content: "PRIVATE-NOTE" }],
      output_config: { effort: "low", format: { type: "json_schema" } },
    });
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("thinking");
  });

  it.each(["refusal", "max_tokens", "schema_enforcement_failed"])(
    "discards a reply that stopped with %s but still reports its cost",
    async (stop_reason) => {
      const { result } = await run(() => reply({ stop_reason }));
      expect(result).toMatchObject({
        ok: false,
        error: { kind: "invalid_output" },
        usage: { costMicros: 18_700 },
      });
    },
  );

  it("treats an empty reply as invalid output", async () => {
    const { result } = await run(() => reply({ content: [] }));
    expect(result).toMatchObject({ ok: false, error: { kind: "invalid_output" } });
  });

  it.each([
    [400, "invalid_output", false],
    [401, "unavailable", true],
    [403, "unavailable", true],
    [429, "rate_limited", true],
    [500, "unavailable", false],
    [503, "unavailable", true],
  ] as const)(
    "maps HTTP %i to %s without retrying or logging",
    async (status, kind, notBilled) => {
      const spies = (["error", "warn", "info", "log", "debug"] as const).map(
        (method) => vi.spyOn(console, method).mockImplementation(() => {}),
      );
      const { fetch, result } = await run(() => errorReply(status));
      expect(result).toMatchObject({ ok: false, error: { kind } });
      expect(!result.ok && Boolean(result.notBilled)).toBe(notBilled);
      expect(JSON.stringify(result)).not.toContain("PRIVATE-NOTE");
      expect(fetch).toHaveBeenCalledTimes(1);
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    },
  );

  it("cancels the request at the deadline and assumes it was billed", async () => {
    const controller = new AbortController();
    const { result } = await run(
      (init) =>
        new Promise<Response>((_, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
          controller.abort();
        }),
      controller.signal,
    );
    expect(result).toEqual({ ok: false, error: { kind: "timeout" } });
  });
});

describe("selectSuggestionProvider", () => {
  beforeEach(() => {
    vi.stubEnv("AI_SUGGESTIONS_PROVIDER", undefined);
    vi.stubEnv("AI_BEDROCK_MODEL", undefined);
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "test-key");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "", "mock"])("uses the mock for %j", (value) => {
    vi.stubEnv("AI_SUGGESTIONS_PROVIDER", value);
    expect(selectSuggestionProvider()).toBeInstanceOf(MockSuggestionProvider);
  });

  it("uses Bedrock only when asked to", () => {
    vi.stubEnv("AI_SUGGESTIONS_PROVIDER", "bedrock");
    expect(selectSuggestionProvider()?.name).toBe("bedrock/sonnet-5.6");
    vi.stubEnv("AI_BEDROCK_MODEL", "haiku-5.5");
    expect(selectSuggestionProvider()?.name).toBe("bedrock/haiku-5.5");
  });

  it("refuses Bedrock in production until the policy covers it", () => {
    vi.stubEnv("AI_SUGGESTIONS_PROVIDER", "bedrock");
    vi.stubEnv("NODE_ENV", "production");
    expect(selectSuggestionProvider()).toBeNull();
  });

  it.each([
    ["AI_SUGGESTIONS_PROVIDER", "Bedrock "],
    ["AI_BEDROCK_MODEL", "toString"],
    ["AWS_BEARER_TOKEN_BEDROCK", ""],
  ])("turns off, not to the mock, when %s is %j", (name, value) => {
    vi.stubEnv("AI_SUGGESTIONS_PROVIDER", "bedrock");
    vi.stubEnv(name, value);
    expect(selectSuggestionProvider()).toBeNull();
  });
});
