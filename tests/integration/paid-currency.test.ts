import { afterEach, describe, expect, it, vi } from "vitest";

import { createExpense, getTripBalances, getTripExpenses, updateExpense } from "@/actions/expense";
import { updateTripCurrency } from "@/actions/trip";
import { GET } from "@/app/api/exchange-rate/route";
import { prisma } from "@/lib/prisma";
import type { ExpenseInput } from "@/types";

import { seedTripWithRoles, seedUser } from "./factories";
import { actAs } from "./helpers";

type Seed = Awaited<ReturnType<typeof seedTripWithRoles>>;

function ramen({ owner, editor, viewer }: Seed, extra: Partial<ExpenseInput> = {}): ExpenseInput {
  return {
    description: "Ramen",
    amountCents: 500_000,
    currency: "JPY",
    tripAmountCents: 3_100,
    category: "FOOD",
    date: "2030-06-01",
    split: { mode: "EQUAL", participantIds: [owner.id, editor.id, viewer.id] },
    ...extra,
  };
}

async function create(seed: Seed, extra: Partial<ExpenseInput> = {}) {
  actAs(seed.owner.id);
  const result = await createExpense(seed.trip.id, ramen(seed, extra));
  if (!result.success) throw new Error(result.error);
  return result.data;
}

const shares = (expense: Awaited<ReturnType<typeof create>>) =>
  expense.splits.map((s) => [s.userId, s.amountCents, s.paidCents]);

describe("an expense paid in another currency", () => {
  it("is split in the trip's currency and keeps what was paid", async () => {
    const seed = await seedTripWithRoles();
    const { owner, editor, viewer } = seed;
    const expense = await create(seed);

    expect(expense).toMatchObject({
      amountCents: 3_100,
      currency: "USD",
      paid: { amountCents: 500_000, currency: "JPY" },
    });
    expect(shares(expense)).toEqual([
      [owner.id, 1_034, 166_700],
      [editor.id, 1_033, 166_700],
      [viewer.id, 1_033, 166_600],
    ]);
    expect(await getTripBalances(seed.trip.id)).toMatchObject({
      data: {
        currency: "USD",
        members: [{ netCents: 2_066 }, { netCents: -1_033 }, { netCents: -1_033 }],
      },
    });
    expect(await getTripExpenses(seed.trip.id)).toMatchObject({
      data: [{ paid: { amountCents: 500_000, currency: "JPY" } }],
    });
  });

  it("scales exact amounts, and works percentages out again", async () => {
    const seed = await seedTripWithRoles();
    const { owner, editor } = seed;
    const exact = await create(seed, {
      split: {
        mode: "EXACT",
        shares: [
          { userId: owner.id, amountCents: 100_000 },
          { userId: editor.id, amountCents: 400_000 },
        ],
      },
    });
    expect(shares(exact)).toEqual([
      [owner.id, 620, 100_000],
      [editor.id, 2_480, 400_000],
    ]);
    const percent = await create(seed, {
      split: {
        mode: "PERCENT",
        shares: [
          { userId: owner.id, percent: 25 },
          { userId: editor.id, percent: 75 },
        ],
      },
    });
    expect(shares(percent)).toEqual([
      [owner.id, 775, 125_000],
      [editor.id, 2_325, 375_000],
    ]);
  });

  it("takes amounts in the hundreds of millions, and gives whole yen back", async () => {
    const seed = await seedTripWithRoles({ currency: "JPY" });
    const villa = await create(seed, {
      currency: "VND",
      amountCents: 30_000_000_000,
      tripAmountCents: 187_805_000,
    });
    expect(villa.paid).toEqual({ amountCents: 30_000_000_000, currency: "VND" });
    expect(villa.splits.every((s) => s.amountCents % 100 === 0)).toBe(true);
  });

  it.each([
    ["no total", { tripAmountCents: null }, "Enter what it came to in USD."],
    ["a negative total", { tripAmountCents: -5 }, "Amount must be a positive whole number of cents."],
    ["a total that's too large", { tripAmountCents: 2_000_000_000 }, "Amount is too large."],
    ["a fraction of a yen", { amountCents: 500_050 }, "The amount must be a whole number in JPY, which has no decimal places."],
    ["an unknown currency", { currency: "XXX" }, "Unsupported currency code."],
  ])("refuses %s", async (_, extra, error) => {
    const seed = await seedTripWithRoles();
    actAs(seed.owner.id);
    expect(await createExpense(seed.trip.id, ramen(seed, extra))).toEqual({ success: false, error });
    expect(await prisma.expense.count()).toBe(0);
  });

  it("can be edited, also back into the trip's currency", async () => {
    const seed = await seedTripWithRoles();
    const { id } = await create(seed);
    expect(await updateExpense(id, ramen(seed, { tripAmountCents: 3_300 }))).toMatchObject({
      data: { amountCents: 3_300, paid: { amountCents: 500_000 } },
    });
    const dollars = { currency: "USD", amountCents: 3_000, tripAmountCents: null };
    expect(await updateExpense(id, ramen(seed, dollars))).toMatchObject({
      data: { amountCents: 3_000, paid: null, splits: [{ paidCents: null }, {}, {}] },
    });
  });

  it("keeps the trip's currency from being relabeled", async () => {
    const seed = await seedTripWithRoles();
    const { id } = await create(seed);
    for (const target of ["EUR", "JPY"]) {
      expect(await updateTripCurrency(seed.trip.id, target, { relabel: true })).toEqual({
        success: false,
        error: `“Ramen” was paid in JPY and converted to USD. Enter it in USD or delete it before switching to ${target}.`,
      });
    }
    await updateExpense(id, ramen(seed, { currency: "USD", amountCents: 3_000 }));
    expect(await updateTripCurrency(seed.trip.id, "EUR", { relabel: true })).toMatchObject({ success: true });
  });
});

describe("the exchange rate the form asks for", () => {
  const ask = (query: string) => GET(new Request(`http://localhost:3000/api/exchange-rate?${query}`));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is for signed-in people, about currencies Roam knows", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json([{ date: "2026-06-01", rate: 0.0062 }]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const good = "from=JPY&to=USD&date=2026-06-01";
    expect((await ask(good)).status).toBe(401);
    actAs((await seedUser()).id);
    for (const bad of ["", "from=JPY&to=XXX&date=2026-06-01", "from=JPY&to=USD&date=June"]) {
      expect((await ask(bad)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await (await ask(good)).json()).toEqual({ rate: 0.0062, day: "2026-06-01" });

    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    expect((await ask(good)).status).toBe(502);
  });
});
