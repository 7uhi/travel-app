# AI features: current state and what's left

Roam has one AI feature, "suggest activity ideas for this trip", built end to
end on a mock provider. No model is connected: nothing leaves the server and
no API key exists. It is off unless `AI_SUGGESTIONS_ENABLED=1`, and each trip's
owner must also turn it on.

## What's left before a real provider goes live

1. **Provider adapter.** Implement `AiSuggestionProvider`
   (`lib/ai/provider.ts`) once and keep its key server-side only (Vercel env).
   `actions/ai-suggestions.ts` currently hardcodes `PROVIDER_NAME = "mock"` and
   passes no provider, so `generateActivitySuggestions` falls back to the mock;
   select the adapter there and record its real name. Don't add a second
   provider without a concrete need.
2. **Prompt and schema mismatch.** The JSON shape in `lib/ai/prompt.ts` doesn't
   mention the top-level `confidence` array that `lib/ai/schemas.ts` reads, so a
   model following the prompt would have every suggestion marked `estimated`.
   Fix the prompt (or use the provider's structured output) and bump
   `AI_PROMPT_VERSION`.
3. **Error handling.** `callOnce` in `lib/ai/generate.ts` treats a provider's
   `rate_limited` and `invalid_output` errors as `unavailable`, so both are
   retried at once and `retryAfterMs` is ignored.
4. **Spend caps.** The daily quotas count requests, not tokens, and the provider
   result carries no usage. Add a per-request token or cost ceiling.
5. **Privacy policy first.** `app/privacy/page.tsx` promises that it will be
   updated, with the provider named, before trip information goes to an outside
   AI company.
6. **UI copy.** `AiSettingsPanel` says the feature runs on a local mock and
   `AiSuggestions` says "Mock suggestions"; change both when that stops being
   true.
7. **Alerting.** Watch FAILED and `validationFailed` rates and latency in the
   `AiGeneration` table.
8. **Qualify the provider** against the cases in `lib/ai/fixtures.ts`, then run
   the full test suite (README → Testing) and look at the feature on desktop
   and mobile.

## How it works

```
Ideas page → suggestActivityIdeas        actions/ai-suggestions.ts
  → loadSuggestionContext                lib/ai/context.ts   this trip only, minimal fields
  → reserveAiGeneration                  lib/ai/usage.ts     membership, consent, quotas
  → generateActivitySuggestions          lib/ai/generate.ts  timeout, retries, validation
      → buildBudgetedAiRequest           lib/ai/prompt.ts
      → AiSuggestionProvider             lib/ai/mock-provider.ts is the only one
  → a person reviews in <AiSuggestions /> → addIdea (the normal permission check)
```

Limits and defaults are in `lib/ai/config.ts`; the ones set by environment
variables are listed in `.env.example`.

## Rules to keep

- **Group preferences come from `profileToPromptContext` only.** No feature
  works out the group's preferences for itself.
- **Consent is per trip and owner-only** (`actions/ai-settings.ts`). It covers
  destination, dates, budget, idea titles and vote counts, planned activity
  titles, and the group preference summary, including must-dos and
  deal-breakers.
- **Dietary and accessibility notes are never sent.** That consent doesn't
  cover them, and `includeSensitiveNotes` stays off.
- **Also kept out of model input:** emails, auth data, invite tokens, expenses,
  packing lists, who voted for what, and other trips.
- **Never log** prompts, notes, or provider responses. `AiGeneration` rows hold
  only outcome, timing, and counts.
- **Provider output is untrusted.** It is validated against a schema, checked
  for repeats of existing ideas and planned activities, and saved only when a
  person adds it. User-entered text is labeled as data in the prompt, which
  doesn't by itself prevent prompt injection.
- **Constraints are never trimmed to fit.** When the prompt is too long, planned
  activities are dropped first, then existing ideas. If vetoes, deal-breakers,
  and conflicts still don't fit, generation fails instead.
- **Quota is reserved before the provider call, with no lock held during it.**
  A failed generation gives its slot back. If recording the outcome fails, the
  slot stays used until the end of the UTC day; nothing cleans it up sooner.

## Trying the mock

Run `AI_SUGGESTIONS_ENABLED=1 npm run dev`, turn suggestions on under the trip's
Preferences tab as its owner, then use "Suggest ideas" on the Ideas tab.
