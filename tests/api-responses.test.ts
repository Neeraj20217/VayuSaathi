import { describe, expect, it } from "vitest";
import { airQualityResponse, citySearchResponse, planResponse } from "@/lib/api-responses";

const city = { id: 1, name: "Delhi", region: null, latitude: 28, longitude: 77 };
const station = { id: 2, name: "Monitor", provider: "Agency", distanceKm: 0 };
const reading = { pollutant: "pm25", value: 0, unit: "µg/m³", timestamp: "2026-11-28T14:00:00+05:30", freshness: "recent" };
const measured = { status: "available", readings: [{ ...reading, station }] };
const modeled = { status: "available", readings: [reading] };
const air = { city, measured, modeled };
const action = { id: "routine", title: "Example action", why: "Example reason" };
const plan = { source: "gemini", basis: "recent-station", actions: { routine: action, indoor: action, travel: action } };

describe("successful API payloads", () => {
  it("accepts valid cities, independent station and model streams and optional plan time", () => {
    expect(citySearchResponse.parse({ cities: [{ ...city, locality: "District" }] }).cities).toHaveLength(1);
    expect(planResponse(1).parse({ air, plan })).toEqual({ air, plan });
    expect(airQualityResponse(1).parse({ ...air, measured: { ...measured, status: "partial" } }).measured.status).toBe("partial");
    for (const status of ["no-data", "unavailable", "unconfigured"]) {
      expect(airQualityResponse(1).safeParse({ ...air, measured: { status, readings: [] } }).success).toBe(true);
    }
  });

  it("binds both air and plan responses to the requested city", () => {
    expect(airQualityResponse(2).safeParse(air).success).toBe(false);
    expect(planResponse(2).safeParse({ air, plan }).success).toBe(false);
  });

  it.each([
    ["missing stream", { city, modeled }],
    ["non-numeric concentration", { ...air, modeled: { ...modeled, readings: [{ ...reading, value: "6" }] } }],
    ["wrong unit", { ...air, modeled: { ...modeled, readings: [{ ...reading, unit: "AQI" }] } }],
    ["invalid timestamp", { ...air, modeled: { ...modeled, readings: [{ ...reading, timestamp: "yesterday" }] } }],
    ["missing station attribution", { ...air, measured: modeled }],
    ["station inside model stream", { ...air, modeled: measured }],
    ["readings in unavailable stream", { ...air, measured: { ...measured, status: "unavailable" } }],
    ["duplicate pollutant", { ...air, modeled: { ...modeled, readings: [reading, reading] } }],
  ])("rejects %s", (_, payload) => {
    expect(airQualityResponse(1).safeParse(payload).success).toBe(false);
  });

  it("rejects incomplete city and action records", () => {
    expect(citySearchResponse.safeParse({ cities: [{ id: 1 }] }).success).toBe(false);
    expect(planResponse(1).safeParse({ air, plan: { ...plan, actions: {} } }).success).toBe(false);
  });
});
