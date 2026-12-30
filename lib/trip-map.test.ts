import { describe, expect, it } from "vitest";

import {
  groupPins,
  isOneSpot,
  mapRows,
  toTripMap,
  waitingQueries,
  type FoundPlace,
  type MapSource,
} from "./trip-map";

const date = (n: number) => new Date(`2030-06-0${n}T00:00:00.000Z`);
const at = (time: string) => new Date(`2030-06-01T${time}:00.000Z`);

const activity = (id: string, data: object = {}) => ({
  id,
  title: id,
  locationName: "Belém" as string | null,
  latitude: null,
  longitude: null,
  mapQuery: null,
  time: null,
  ...data,
});
const booking = (data: object = {}) => ({
  ...activity("b1"),
  type: "STAY" as const,
  startDate: null,
  startTime: null,
  endDate: null,
  ...data,
});
const source = (data: Partial<MapSource> = {}): MapSource => ({
  destination: "Lisbon, Portugal",
  days: [],
  bookings: [],
  ...data,
});

describe("mapRows", () => {
  it("numbers activities by time like the day list, counting those without a location", () => {
    const rows = mapRows(
      source({
        days: [
          {
            date: date(1),
            activities: [
              activity("untimed"),
              activity("late", { time: at("19:00") }),
              activity("early", { time: at("09:00"), locationName: null }),
            ],
          },
          { date: date(2), activities: [activity("next day")] },
        ],
      }),
    );
    expect(rows.map((row) => [row.id, row.number, row.days, row.time])).toEqual([
      ["late", 2, [0], "19:00"],
      ["untimed", 3, [0], null],
      ["next day", 1, [1], null],
    ]);
  });

  it("puts a stay on each of its days and leaves flights and trains out", () => {
    const days = [1, 2, 3].map((n) => ({ date: date(n), activities: [] }));
    const daysOf = (data: object) =>
      mapRows(source({ days, bookings: [booking(data)] })).map((row) => row.days);
    expect(daysOf({ startDate: date(2), endDate: date(3) })).toEqual([[1, 2]]);
    expect(daysOf({ startDate: date(3) })).toEqual([[2]]);
    expect(daysOf({ startDate: date(9) })).toEqual([[]]);
    expect(daysOf({})).toEqual([[]]);
    expect(daysOf({ type: "FLIGHT", startDate: date(1) })).toEqual([]);
    expect(daysOf({ type: "TRAIN", startDate: date(1) })).toEqual([]);
  });

  it("looks up each location once, and again when its text or the destination changes", () => {
    const found = { latitude: 38.7, longitude: -9.2, mapQuery: "Belém, Lisbon, Portugal" };
    const map = (destination: string, ...activities: ReturnType<typeof activity>[]) => {
      const rows = mapRows(source({ destination, days: [{ date: date(1), activities }] }));
      return [waitingQueries(rows), toTripMap(rows).places.map((place) => place.position)];
    };
    expect(map("Lisbon, Portugal", activity("a", found))).toEqual([[], [[-9.2, 38.7]]]);
    expect(map("Lisbon, Portugal", activity("a", { ...found, latitude: null }))).toEqual([
      [],
      [null],
    ]);
    expect(map("Lisbon, Portugal", activity("a"), activity("b"))).toEqual([
      ["Belém, Lisbon, Portugal"],
      [null, null],
    ]);
    expect(map("Pará, Brazil", activity("a", found))).toEqual([["Belém, Pará, Brazil"], [null]]);
    expect(map("Lisbon, Portugal", activity("a", { ...found, locationName: "Porto" }))).toEqual([
      ["Porto, Lisbon, Portugal"],
      [null],
    ]);
  });
});

describe("groupPins", () => {
  const place = (id: string, position: [number, number]): FoundPlace => ({
    ...toTripMap(mapRows(source({ bookings: [booking()] }))).places[0],
    id,
    position,
  });
  const zoom = (scale: number) => ([x, y]: [number, number]) => ({ x: x * scale, y: y * scale });
  const places = [place("a", [0, 0]), place("b", [9, 0]), place("c", [1, 0]), place("d", [0, 0])];
  const ids = (scale: number) =>
    groupPins(places, zoom(scale), { width: 10, height: 10 }).map((group) => group.map(({ id }) => id));

  it("puts places under one pin while their pins would overlap", () => {
    expect(ids(1)).toEqual([["a", "b", "c", "d"]]);
    expect(ids(5)).toEqual([["a", "c", "d"], ["b"]]);
    expect(ids(20)).toEqual([["a", "d"], ["b"], ["c"]]);
  });

  it("lets wide pins sit closer above each other than side by side", () => {
    const wide = { width: 60, height: 30 };
    const count = (position: [number, number]) =>
      groupPins([place("a", [0, 0]), place("b", position)], zoom(1), wide).length;
    expect(count([30, 0])).toBe(1);
    expect(count([0, 30])).toBe(2);
  });

  it("knows when zooming in won't split a group", () => {
    expect(isOneSpot([places[0], places[3], place("e", [0.00001, 0])])).toBe(true);
    expect(isOneSpot([places[0], places[1]])).toBe(false);
  });
});
