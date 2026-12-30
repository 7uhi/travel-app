import { describe, expect, it } from "vitest";

import { addBooking, deleteBooking, getBookings, updateBooking } from "@/actions/bookings";
import { createExpense, deleteExpense } from "@/actions/expense";
import { leaveTrip } from "@/actions/members";
import { getTripHeader, updateTripCurrency } from "@/actions/trip";
import { GET } from "@/app/trips/[id]/calendar/route";
import { prisma } from "@/lib/prisma";
import type { BookingInput } from "@/types";

import { seedTripWithRoles } from "./factories";
import { actAs } from "./helpers";

const input = (data: Partial<BookingInput> = {}): BookingInput => ({
  type: "STAY",
  title: "Casa Azul",
  confirmationCode: "AZ-991",
  startDate: "2030-06-01",
  startTime: "15:00",
  endDate: "2030-06-03",
  endTime: "11:00",
  isPrivate: false,
  ...data,
});

async function seedBooking(userId: string, tripId: string, data: Partial<BookingInput> = {}) {
  actAs(userId);
  const result = await addBooking(tripId, input(data));
  if (!result.success) throw new Error(result.error);
  return result.data.id;
}

const titles = async (tripId: string) => {
  const result = await getBookings(tripId);
  return result.success ? result.data.map((b) => b.title) : result.error;
};

const NOT_FOUND = { success: false, error: "Booking not found." };

describe("shared bookings", () => {
  it("are added by editors and seen by every member, not by outsiders", async () => {
    const { trip, editor, viewer, outsider } = await seedTripWithRoles();
    await seedBooking(editor.id, trip.id, { link: "booking.com/azul", notes: "  Door 4 " });

    actAs(viewer.id);
    expect(await getBookings(trip.id)).toMatchObject({
      success: true,
      data: [
        {
          ...input(),
          link: "https://booking.com/azul",
          notes: "Door 4",
          locationName: null,
          createdBy: { id: editor.id },
        },
      ],
    });
    actAs(outsider.id);
    expect(await titles(trip.id)).toBe("Trip not found.");
    expect(await addBooking(trip.id, input({ isPrivate: true }))).toEqual({
      success: false,
      error: "Trip not found.",
    });
  });

  it("can't be added, changed or deleted by viewers or outsiders", async () => {
    const { trip, owner, viewer, outsider } = await seedTripWithRoles();
    const id = await seedBooking(owner.id, trip.id);

    actAs(viewer.id);
    expect(await addBooking(trip.id, input())).toMatchObject({ success: false });
    expect(await updateBooking(id, input({ title: "Mine" }))).toMatchObject({ success: false });
    expect(await deleteBooking(id)).toMatchObject({ success: false });
    actAs(outsider.id);
    expect(await updateBooking(id, input({ title: "Mine" }))).toEqual(NOT_FOUND);
    expect(await deleteBooking(id)).toEqual(NOT_FOUND);

    expect(await prisma.booking.findMany()).toMatchObject([{ title: "Casa Azul" }]);
  });

  it("can be changed and deleted by any editor, but hidden only by who added it", async () => {
    const { trip, owner, editor } = await seedTripWithRoles();
    const id = await seedBooking(owner.id, trip.id);

    actAs(editor.id);
    expect(await updateBooking(id, input({ title: "Casa Verde" }))).toMatchObject({ success: true });
    expect(await updateBooking(id, input({ isPrivate: true }))).toMatchObject({
      success: false,
      error: expect.stringContaining("person who added"),
    });
    actAs(owner.id);
    expect(await updateBooking(id, input({ isPrivate: true }))).toMatchObject({ success: true });
    actAs(editor.id);
    expect(await titles(trip.id)).toEqual([]);

    actAs(owner.id);
    expect(await updateBooking(id, input())).toMatchObject({ success: true });
    actAs(editor.id);
    expect(await deleteBooking(id)).toMatchObject({ success: true });
    expect(await titles(trip.id)).toEqual([]);
  });
});

describe("where a flight goes", () => {
  it("is kept for flights and trains only, with airport codes in capitals", async () => {
    const { trip, editor } = await seedTripWithRoles();
    const places = { fromPlace: " ewr ", toPlace: "Lisbon Portela" };
    const id = await seedBooking(editor.id, trip.id, { type: "FLIGHT", ...places });
    const stored = () =>
      prisma.booking.findUnique({ where: { id }, select: { fromPlace: true, toPlace: true } });
    expect(await stored()).toEqual({ fromPlace: "EWR", toPlace: "Lisbon Portela" });

    expect(await updateBooking(id, input({ type: "FLIGHT", toPlace: "x".repeat(41) }))).toEqual({
      success: false,
      error: "To must be 40 characters or fewer.",
    });
    await updateBooking(id, input({ type: "STAY", ...places }));
    expect(await stored()).toEqual({ fromPlace: null, toPlace: null });
  });
});

describe("private bookings", () => {
  it("are hidden from everyone else, the owner included", async () => {
    const { trip, owner, viewer } = await seedTripWithRoles();
    const id = await seedBooking(viewer.id, trip.id, { title: "My flight", isPrivate: true });
    expect(await titles(trip.id)).toEqual(["My flight"]);

    actAs(owner.id);
    expect(await titles(trip.id)).toEqual([]);
    expect(await updateBooking(id, input())).toEqual(NOT_FOUND);
    expect(await deleteBooking(id)).toEqual(NOT_FOUND);
  });

  it("let a viewer edit and delete, but not share, their own", async () => {
    const { trip, viewer } = await seedTripWithRoles();
    const id = await seedBooking(viewer.id, trip.id, { isPrivate: true });
    expect(await updateBooking(id, input())).toMatchObject({ success: false });
    expect(await updateBooking(id, input({ title: "New", isPrivate: true }))).toMatchObject({
      success: true,
    });
    expect(await titles(trip.id)).toEqual(["New"]);
    expect(await deleteBooking(id)).toMatchObject({ success: true });
  });

  it("go when their owner leaves, while shared ones stay", async () => {
    const { trip, owner, editor } = await seedTripWithRoles();
    await seedBooking(editor.id, trip.id, { title: "Private", isPrivate: true });
    await seedBooking(editor.id, trip.id, { title: "Shared" });
    await expect(leaveTrip(trip.id)).rejects.toThrow("/trips");
    actAs(owner.id);
    expect(await titles(trip.id)).toEqual(["Shared"]);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("reach only their owner's calendar file, without confirmation numbers", async () => {
    const { trip, owner, viewer } = await seedTripWithRoles();
    await seedBooking(owner.id, trip.id);
    await seedBooking(viewer.id, trip.id, { title: "My flight", type: "FLIGHT", isPrivate: true });
    const calendar = async (userId: string) => {
      actAs(userId);
      const response = await GET(new Request(`http://localhost:3000/trips/${trip.id}/calendar`), {
        params: Promise.resolve({ id: trip.id }),
      });
      return response.text();
    };
    const [ownerFile, viewerFile] = [await calendar(owner.id), await calendar(viewer.id)];
    expect(ownerFile).toContain("SUMMARY:Check in: Casa Azul");
    expect(ownerFile).not.toContain("My flight");
    expect(viewerFile).toContain("SUMMARY:Departs: My flight");
    expect(viewerFile).not.toContain("AZ-991");
  });
});

describe("what bookings cost", () => {
  const header = async (tripId: string) => {
    const result = await getTripHeader(tripId);
    if (!result.success) throw new Error(result.error);
    return { planned: result.data.plannedCost, spentCents: result.data.spentCents };
  };
  const log = (tripId: string, bookingId: string, payer: string, amountCents = 41_000) =>
    createExpense(tripId, {
      description: "Casa Azul",
      amountCents,
      category: "LODGING",
      date: "2030-05-01",
      split: { mode: "EQUAL", participantIds: [payer] },
      bookingId,
    });

  it("is planned until it's in Expenses, and then counted once", async () => {
    const { trip, owner, editor } = await seedTripWithRoles();
    const id = await seedBooking(owner.id, trip.id, { cost: 400.004 });
    expect(await getBookings(trip.id)).toMatchObject({ data: [{ cost: 400, expenseCents: null }] });
    expect(await header(trip.id)).toEqual({ planned: 400, spentCents: 0 });

    actAs(editor.id);
    const logged = await log(trip.id, id, editor.id);
    if (!logged.success) throw new Error(logged.error);
    expect(await getBookings(trip.id)).toMatchObject({ data: [{ cost: 400, expenseCents: 41_000 }] });
    expect(await header(trip.id)).toEqual({ planned: 410, spentCents: 41_000 });

    // Deleting either one leaves the other.
    await deleteExpense(logged.data.id);
    expect(await getBookings(trip.id)).toMatchObject({ data: [{ cost: 400, expenseCents: null }] });
    await log(trip.id, id, editor.id);
    await deleteBooking(id);
    expect(await header(trip.id)).toEqual({ planned: 0, spentCents: 41_000 });
  });

  it("goes into Expenses once, even when two people add it together", async () => {
    const { trip, owner, editor } = await seedTripWithRoles();
    const id = await seedBooking(owner.id, trip.id, { cost: 400 });
    const results = await Promise.all([log(trip.id, id, owner.id), log(trip.id, id, editor.id)]);
    results.push(await log(trip.id, id, owner.id));
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(results.filter((r) => !r.success)).toEqual(
      Array(2).fill({
        success: false,
        error: "This booking is already in Expenses. Refresh to see it.",
      }),
    );
    expect(await prisma.expense.count()).toBe(1);
  });

  it("stays out of the group's budget and Expenses while the booking is private", async () => {
    const { trip, owner } = await seedTripWithRoles();
    const id = await seedBooking(owner.id, trip.id, { cost: 400, isPrivate: true });
    expect(await header(trip.id)).toEqual({ planned: 0, spentCents: 0 });
    expect(await log(trip.id, id, owner.id)).toEqual({ success: false, error: "Booking not found." });
  });

  it("can't be logged on another trip", async () => {
    const [a, b] = [await seedTripWithRoles(), await seedTripWithRoles()];
    const id = await seedBooking(a.owner.id, a.trip.id, { cost: 400 });
    actAs(b.owner.id);
    expect(await log(b.trip.id, id, b.owner.id)).toEqual({ success: false, error: "Booking not found." });
  });

  it("needs a confirmation before the trip's currency changes", async () => {
    const { trip, owner } = await seedTripWithRoles();
    await seedBooking(owner.id, trip.id, { cost: 400.5 });
    expect(await updateTripCurrency(trip.id, "JPY")).toMatchObject({
      success: false,
      error: expect.stringContaining("confirmed first"),
    });
    expect(await updateTripCurrency(trip.id, "JPY", { relabel: true })).toMatchObject({ success: true });
  });
});

describe("what a booking accepts", () => {
  it.each([
    ["no title", { title: "  " }],
    ["a time without a day", { startDate: null }],
    ["an end before the start", { endDate: "2030-05-31" }],
    ["an impossible day", { startDate: "2030-02-31" }],
    ["an impossible time", { endTime: "25:00" }],
    ["an unsafe link", { link: "javascript:alert(1)" }],
    ["a very long confirmation number", { confirmationCode: "9".repeat(41) }],
    ["a negative cost", { cost: -1 }],
    ["a cost that isn't a number", { cost: Number.NaN }],
    ["an enormous cost", { cost: 1e10 }],
    ["an unknown type", { type: "BOAT" as never }],
  ])("refuses %s", async (_, data) => {
    const { trip, owner } = await seedTripWithRoles();
    actAs(owner.id);
    expect(await addBooking(trip.id, input(data))).toMatchObject({ success: false });
    expect(await prisma.booking.count()).toBe(0);
  });

  it("allows a title alone, and a flight that lands the day before", async () => {
    const { trip, owner } = await seedTripWithRoles();
    await seedBooking(owner.id, trip.id, {
      startDate: null,
      startTime: null,
      endDate: null,
      endTime: null,
      confirmationCode: null,
    });
    await seedBooking(owner.id, trip.id, { type: "FLIGHT", endDate: "2030-05-31" });
    expect(await prisma.booking.count()).toBe(2);
  });
});
