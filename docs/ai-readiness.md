# AI features: current state and what's left

Roam has one AI feature, "suggest activity ideas for this trip". It is off
unless `AI_SUGGESTIONS_ENABLED=1`, and each trip's owner must also turn it on.

It runs on a built-in mock. A connection to Claude on Amazon Bedrock is built
but has never been called with a real key, and a production build refuses to use
it: `EXTERNAL_PROVIDER_ALLOWED_IN_PRODUCTION` in `lib/ai/select-provider.ts` is
`false`. So nothing leaves the server on the live site, whatever its
environment variables say.

## What's left before it goes live

1. **Privacy policy published.** `app/privacy/page.tsx` names AWS and Claude and
   promises an earliest start date, `AI_EARLIEST_START` in `lib/legal.ts`. If the
   policy is published late, move that date to at least two weeks after it. A
   notice on the trips page points to the change until `POLICY_NOTICE_UNTIL`.
2. **No storage at AWS.** The policy says our AWS account is set not to store
   requests or replies, so do this before sending any real trip's data. With the
   AWS command line, for each of `us-east-2`, `us-east-1` and `us-west-2` (the
   regions a request can be processed in):
   `aws bedrock put-account-data-retention --mode none --region us-east-2`, then
   check it with `aws bedrock get-account-data-retention --region us-east-2`.
3. **AWS access.** Submit Anthropic's use-case form in Bedrock, check the
   account's quotas, and create a Bedrock API key limited to this use.
4. **Trial on made-up trips**, locally, with the cases in `lib/ai/fixtures.ts`.
   Compare `sonnet-5.6` with `haiku-5.5`, measure how long replies take against
   the two-minute limit, and check the prices in `lib/ai/bedrock-provider.ts`
   against the AWS bill. They are the list price plus 10% for US processing.
5. **Alerting.** Watch FAILED and `validationFailed` rates, `durationMs`, and
   `costMicros` in the `AiGeneration` table.
6. Set `EXTERNAL_PROVIDER_ALLOWED_IN_PRODUCTION` to `true`, run the full test
   suite (README → Testing), and look at the feature on desktop and mobile.

## How it works

```
Ideas page → suggestActivityIdeas        actions/ai-suggestions.ts
  → loadSuggestionContext                lib/ai/context.ts   this trip only, minimal fields
  → selectSuggestionProvider             lib/ai/select-provider.ts   mock or Bedrock
  → reserveAiGeneration                  lib/ai/usage.ts     membership, consent, limits
  → generateActivitySuggestions          lib/ai/generate.ts  timeout, retries, validation
      → buildBudgetedAiRequest           lib/ai/prompt.ts
      → AiSuggestionProvider             lib/ai/mock-provider.ts or bedrock-provider.ts
  → a person reviews in <AiSuggestions /> → addIdea (the normal permission check)
```

Limits and defaults are in `lib/ai/config.ts`; the ones set by environment
variables are listed in `.env.example`.

## Spending limits

One click sends at most one paid request, and a reply is capped at 4,000 tokens.
That is about 2 cents typically and 9 cents at most on `sonnet-5.6`.

By default a person gets 10 requests a day, a trip 20, and all of Roam 50. All of
Roam may also spend at most $20 a month. Roam enforces that itself, because AWS
keeps charging after credits run out. Days and months are in UTC.

Before a call, its row in `AiGeneration` holds the most it could cost
(`costMicros`, millionths of a dollar). Afterwards that becomes the real cost,
or stays at the maximum if the real one is unknown, as after a timeout.

## Rules to keep

- **Group preferences come from `profileToPromptContext` only.** No feature
  works out the group's preferences for itself.
- **Consent has two parts.** The owner turns the feature on for a trip
  (`actions/ai-settings.ts`), which covers destination, dates, budget, idea
  titles and vote counts, and planned activity titles. Each member decides about
  their own profile and trip answers, including must-dos and dealbreakers, and
  confirms they're 18 or over. Until they do, their answers are left out and
  they can't ask for ideas.
- **Raise `AI_CONSENT_VERSION`** (`lib/ai/consent.ts`) when something new is sent
  or the provider changes, and update the policy first. Every trip and member is
  then off until they agree again.
- **Dietary and accessibility notes are never sent.** That consent doesn't
  cover them, and `includeSensitiveNotes` stays off.
- **Also kept out of model input:** emails, auth data, invite tokens, expenses,
  packing lists, who voted for what, and other trips.
- **Never log** prompts, notes, or provider responses. `AiGeneration` rows hold
  only outcome, timing, token counts, and cost.
- **Provider output is untrusted.** It is validated against a schema, checked
  for repeats of existing ideas and planned activities, and saved only when a
  person adds it. User-entered text is labeled as data in the prompt, which
  doesn't by itself prevent prompt injection.
- **Constraints are never trimmed to fit.** When the prompt is too long, planned
  activities are dropped first, then existing ideas. If vetoes, deal-breakers,
  and conflicts still don't fit, generation fails instead.
- **Limits are reserved before the provider call, with no lock held during it.**
  A failed request keeps its place in every limit unless it certainly cost
  nothing. If recording the outcome fails, the row stays at its maximum cost.
- **`AiGeneration` rows are never deleted to free quota.** They outlive their
  trip, with the link to it removed, so deleting a trip can't reset a limit.
- **A wrong provider setting turns suggestions off.** It never falls back to
  another provider.

## Trying the mock

Run `AI_SUGGESTIONS_ENABLED=1 npm run dev`, turn suggestions on under the trip's
Preferences tab as its owner, then use "Suggest ideas" on the Ideas tab.
