import { z } from "zod";

import { INTEREST_TAGS } from "@/lib/preference-questions";
import type {
  ActivityIdeaInput,
  ActivityInput,
  BookingInput,
  CommentTarget,
  ExpenseInput,
  PackingItemInput,
  PackingTemplateInput,
  PollClosing,
  PollInput,
  TripInput,
} from "@/types";

/**
 * Shape checks for server action arguments. Server actions are public POST
 * endpoints, so their TypeScript parameter types are only a promise about
 * well-behaved clients; these schemas enforce the shape at runtime before any
 * business validation runs. They only check types and payload bounds — the
 * user-facing rules (required fields, length limits, ranges) stay in each
 * action, where they produce specific messages.
 *
 * Numbers accept NaN so a mistyped field reaches the action's own "must be a
 * number" message instead of a generic rejection.
 */

const text = z.string().max(10_000);
const id = z.string().min(1).max(200);
const numeric = z.union([z.number(), z.nan()]);
/** A longitude and latitude. */
const spot = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

const ACTIVITY_TYPE_VALUES = [...INTEREST_TAGS, "OTHER"] as const;

export const INVALID_INPUT = "That request wasn't in the expected format.";

export const idSchema = id;

/** An ISO 4217 code; actions check it against lib/currencies for a specific message. */
export const currencySchema = z.string().max(3);

export const tripInputSchema: z.ZodType<TripInput> = z.object({
  title: text,
  destination: text.optional(),
  startDate: text.optional(),
  endDate: text.optional(),
  windowStart: text.optional(),
  windowEnd: text.optional(),
  durationDays: numeric.optional(),
  currency: currencySchema.optional(),
  totalBudget: numeric.nullish(),
});

export const activityInputSchema: z.ZodType<Omit<ActivityInput, "tripDayId">> =
  z.object({
    title: text,
    description: text.nullish(),
    time: text.nullish(),
    locationName: text.nullish(),
    locationSpot: spot.nullish(),
    cost: numeric.nullish(),
    type: z.enum(ACTIVITY_TYPE_VALUES).nullish(),
  });

const splitSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("EQUAL"), participantIds: z.array(id).max(500) }),
  z.object({
    mode: z.literal("EXACT"),
    shares: z.array(z.object({ userId: id, amountCents: numeric })).max(500),
  }),
  z.object({
    mode: z.literal("PERCENT"),
    shares: z.array(z.object({ userId: id, percent: numeric })).max(500),
  }),
]);

export const expenseInputSchema: z.ZodType<ExpenseInput> = z.object({
  description: text,
  amountCents: numeric,
  currency: text.optional(),
  tripAmountCents: numeric.nullish(),
  category: z.string() as z.ZodType<ExpenseInput["category"]>,
  date: text,
  paidById: id.optional(),
  bookingId: id.optional(),
  split: splitSchema,
});

export const repaymentInputSchema = z.object({
  fromUserId: id,
  toUserId: id,
  amountCents: numeric,
});

export const packingItemInputSchema: z.ZodType<PackingItemInput> = z.object({
  name: text,
  category: z.string() as z.ZodType<PackingItemInput["category"]>,
  assigneeId: id.nullish(),
  personal: z.boolean().optional(),
});

export const packingItemUpdateSchema = z.object({
  name: text.optional(),
  category: (z.string() as z.ZodType<PackingItemInput["category"]>).optional(),
  assigneeId: id.nullable().optional(),
});

export const packingTemplateInputSchema: z.ZodType<PackingTemplateInput> =
  z.object({
    name: text,
    items: z
      .array(
        z.object({
          name: text,
          category: z.string() as z.ZodType<PackingItemInput["category"]>,
        }),
      )
      .max(1_000),
  });

export const activityIdeaInputSchema: z.ZodType<ActivityIdeaInput> = z.object({
  title: text,
  description: text.nullish(),
  locationName: text.nullish(),
  locationSpot: spot.nullish(),
  link: text.nullish(),
  estimatedCost: numeric.nullish(),
});

export const promoteIdeaInputSchema = z.object({
  title: text,
  time: text.nullish(),
});

export const bookingInputSchema: z.ZodType<BookingInput> = z.object({
  type: z.enum(["FLIGHT", "TRAIN", "STAY", "CAR", "FOOD", "OTHER"]),
  title: text,
  confirmationCode: text.nullish(),
  startDate: text.nullish(),
  startTime: text.nullish(),
  endDate: text.nullish(),
  endTime: text.nullish(),
  fromPlace: text.nullish(),
  toPlace: text.nullish(),
  locationName: text.nullish(),
  locationSpot: spot.nullish(),
  link: text.nullish(),
  notes: text.nullish(),
  cost: numeric.nullish(),
  isPrivate: z.boolean(),
});

export const pollClosingSchema: z.ZodType<PollClosing> = z.discriminatedUnion("when", [
  z.object({ when: z.literal("deadline"), closesAt: text }),
  z.object({ when: z.literal("allVoted") }),
  z.object({ when: z.literal("manual") }),
]);

export const pollInputSchema: z.ZodType<PollInput> = z.object({
  question: text,
  options: z.array(text).max(100),
  multiple: z.boolean(),
  closing: pollClosingSchema,
});

export const commentTargetSchema: z.ZodType<CommentTarget> = z.union([
  z.strictObject({ activityId: id }),
  z.strictObject({ ideaId: id }),
]);

export const commentTextSchema = text;

/** A browser's push subscription, as its toJSON() gives it. */
export const pushDeviceSchema = z.object({
  endpoint: z.string().max(2_000),
  keys: z.object({
    // A P-256 public key and a 16-byte secret, both in base64url.
    p256dh: z.string().regex(/^[\w-]{87}=?$/),
    auth: z.string().regex(/^[\w-]{22}(==)?$/),
  }),
});

export const pollVotesSchema = z.array(id).max(100);

export const availabilityDatesSchema = z.array(text).max(400);

/** Parses an action argument against its schema; null when it doesn't fit. */
export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}

/* Trip lifecycle, membership, and sharing */

export const tripDetailsInputSchema = z.object({
  title: text,
  destination: text.nullish(),
});

export const rescheduleInputSchema = z.object({
  startDate: text,
  endDate: text,
});

export const deleteTripConfirmationSchema = text;

export const deleteAccountConfirmationSchema = text;

export const archivedFlagSchema = z.boolean();

/** Roles a member can be moved between; ownership only moves by transfer. */
export const memberRoleSchema = z.enum(["EDITOR", "VIEWER"]);
