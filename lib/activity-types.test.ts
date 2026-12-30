import { describe, expect, it } from "vitest";

import { activityType, guessActivityType, typeOfPlace } from "./activity-types";

describe("guessActivityType", () => {
  it.each([
    ["Osaka Castle", "HISTORY"],
    ["Tōdai-ji Temple and Nara Park", "HISTORY"],
    ["Nara Park", "NATURE"],
    ["Musée d'Orsay", "ART_MUSEUMS"],
    ["Edo-Tokyo Museum", "ART_MUSEUMS"],
    ["Kuromon Market", "SHOPPING"],
    ["Arima Onsen", "WELLNESS"],
    ["Hike the Minoh trail", "HIKING"],
    ["Bondi beach", "BEACH"],
    ["Walk around Shinsekai", "LOCAL_LIFE"],
    ["Dinner at the castle", "FOOD"],
    ["Pub crawl", "NIGHTLIFE"],
    ["Surfing lesson at the beach", "WATER_SPORTS"],
  ])("reads %s as %s", (title, type) => {
    expect(guessActivityType(title)).toBe(type);
  });

  it.each([
    "Universal Studios",
    "Theme park day",
    "Check in at Park Hotel",
    "Train from Temple Station",
    "Artisan workshop",
    "Start of the tour",
    "Park the car",
    "Fly to Fort Lauderdale",
  ])("doesn't guess for %s", (title) => {
    expect(guessActivityType(title)).toBeNull();
  });

  it("goes by what people do there, then the place, then its name", () => {
    expect(guessActivityType("Lunch", "Osaka Castle, Osaka", "HISTORY")).toBe("FOOD");
    expect(guessActivityType("Morning visit", "Shitennoji, Osaka", "HISTORY")).toBe("HISTORY");
    expect(guessActivityType("Morning visit", "Ueno Park, Tokyo")).toBe("NATURE");
    expect(guessActivityType("Morning visit", "The Hut, Long Beach")).toBeNull();
    expect(guessActivityType("Morning visit", "12 Castle Street, Dublin")).toBeNull();
  });
});

it("prefers a picked type, including none of them", () => {
  const museum = { title: "City museum", locationName: null };
  expect(activityType({ ...museum, type: null })).toBe("ART_MUSEUMS");
  expect(activityType({ ...museum, type: "HISTORY" })).toBe("HISTORY");
  expect(activityType({ ...museum, type: "OTHER" })).toBe("OTHER");
});

it("knows what a place's category is to a traveler", () => {
  expect(typeOfPlace("tourism.sights.castle")).toBe("HISTORY");
  expect(typeOfPlace("tourism.sights.place_of_worship.temple")).toBe("HISTORY");
  expect(typeOfPlace("tourism.sights.tower")).toBeNull();
  expect(typeOfPlace("catering.bar")).toBe("NIGHTLIFE");
  expect(typeOfPlace("catering.restaurant.sushi")).toBe("FOOD");
  expect(typeOfPlace("natural.water.hot_spring")).toBe("WELLNESS");
  expect(typeOfPlace("national_park")).toBe("NATURE");
  expect(typeOfPlace("accommodation.hotel")).toBeNull();
  expect(typeOfPlace(undefined)).toBeNull();
});
