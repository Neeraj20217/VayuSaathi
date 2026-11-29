import { describe, expect, it } from "vitest";
import { ACTION_BENEFIT_SUMMARY, classifyActionPlanError, getRelevantCircumstances, PLAN_BASIS_COPY } from "@/lib/plan-presentation";
import { ApiRequestError } from "@/lib/http-client";
import { classifyReadingFreshness } from "@/lib/freshness";
import { findNearestSupportedMetro } from "@/lib/geography";
import { formatConcentration, formatIstTimestamp, formatRelativeAge } from "@/lib/formatting";
import { FRESHNESS_CATEGORIES, FRESHNESS_META, getDataSourceMessage, summarizeDataFreshness } from "@/lib/air-quality-presentation";
import type { AirQuality, Plan, Profile } from "@/lib/contracts";

const baseCity = {
  id: 1273294,
  name: "Delhi",
  region: "National Capital Territory of Delhi",
  latitude: 28.65,
  longitude: 77.23,
};

describe("air-quality presentation helpers", () => {
  it("formats concentrations consistently and renders IST timestamps", () => {
    expect(formatConcentration(149.8)).toBe("149.8");
    expect(formatConcentration(262)).toBe("262.0");
    expect(formatConcentration(0)).toBe("0.0");

    const formatted = formatIstTimestamp("2026-11-28T06:30:00.000Z");
    expect(formatted).toContain("IST");
    expect(formatIstTimestamp("invalid-date")).toBe("Timestamp unavailable");
  });

  it("distinguishes freshness tiers and provider error states clearly", () => {
    expect(FRESHNESS_META.recent.tone).toBe("recent");
    expect(FRESHNESS_META.delayed.tone).toBe("delayed");
    expect(FRESHNESS_META.stale.tone).toBe("stale");
    expect(FRESHNESS_META.future.tone).toBe("future");

    expect(getDataSourceMessage("measured", "available")).toBeNull();
    expect(getDataSourceMessage("measured", "no-data")).toContain("25 km");
    expect(getDataSourceMessage("measured", "unavailable")).toContain("temporarily unavailable");
    expect(getDataSourceMessage("modeled", "unavailable")).toContain("temporarily unavailable");
    expect(getDataSourceMessage("measured", "partial")).toContain("Available readings");
  });

  it("suppresses freshness warnings when all data is recent and summarizes delayed, stale, future and unavailable states dynamically", () => {
    const now = Date.parse("2026-11-28T10:00:00Z");

    expect(FRESHNESS_CATEGORIES.map((c) => c.label)).toEqual(["Recent", "Delayed", "Stale"]);
    expect(formatRelativeAge("2026-11-28T06:00:00Z", now)).toBe("4 hours ago");
    expect(formatRelativeAge("2026-11-28T06:25:00Z", now)).toBe("3 hours 35 minutes ago");
    expect(formatRelativeAge("2026-11-27T09:30:00Z", now)).toBe("over 24 hours ago");

    const recentAir: AirQuality = {
      city: baseCity,
      measured: {
        status: "available",
        readings: [
          { pollutant: "pm25", value: 45, unit: "µg/m³", timestamp: "2026-11-28T09:00:00Z", freshness: "recent" },
        ],
      },
      modeled: {
        status: "available",
        readings: [
          { pollutant: "pm25", value: 40, unit: "µg/m³", timestamp: "2026-11-28T09:00:00Z", freshness: "recent" },
        ],
      },
    };
    expect(summarizeDataFreshness(recentAir, now).shouldShow).toBe(false);

    const mixedAir: AirQuality = {
      city: baseCity,
      measured: {
        status: "available",
        readings: [
          {
            pollutant: "pm25",
            value: 103,
            unit: "µg/m³",
            timestamp: "2026-11-28T06:00:00Z",
            freshness: "delayed",
            station: { id: 8118, name: "ITO, New Delhi - CPCB", provider: "CPCB", distanceKm: 2.8 },
          },
          {
            pollutant: "pm10",
            value: 210.9,
            unit: "µg/m³",
            timestamp: "2026-11-26T04:00:00Z",
            freshness: "stale",
            station: { id: 5613, name: "Mandir Marg - DPCC", provider: "DPCC", distanceKm: 4.1 },
          },
        ],
      },
      modeled: {
        status: "available",
        readings: [
          { pollutant: "pm25", value: 96.9, unit: "µg/m³", timestamp: "2026-11-28T09:30:00Z", freshness: "recent" },
        ],
      },
    };
    const mixedSummary = summarizeDataFreshness(mixedAir, now);
    expect(mixedSummary.shouldShow).toBe(true);
    expect(mixedSummary.tone).toBe("warning");
    expect(mixedSummary.details).toHaveLength(2);
    expect(mixedSummary.details[0]).toMatchObject({
      pollutantLabel: "PM2.5",
      stationName: "ITO, New Delhi - CPCB",
      providerName: "CPCB",
      ageDescription: "4 hours ago",
    });
    expect(mixedSummary.recommendationImpact).toContain("Open-Meteo / CAMS regional estimates instead");
    expect(mixedSummary.camsStatusMessage).toContain("PM2.5");
    expect(mixedSummary.excludedItems).toEqual(["PM2.5 (station)", "PM10 (station)"]);

    const partialStationAir: AirQuality = {
      city: baseCity,
      measured: {
        status: "available",
        readings: [
          {
            pollutant: "pm25",
            value: 140,
            unit: "µg/m³",
            timestamp: "2026-11-28T09:30:00Z",
            freshness: "recent",
            station: { id: 8118, name: "New Delhi", provider: "AirNow", distanceKm: 1.9 },
          },
          {
            pollutant: "pm10",
            value: 171,
            unit: "µg/m³",
            timestamp: "2026-11-28T06:00:00Z",
            freshness: "delayed",
            station: { id: 5613, name: "ITO, New Delhi - CPCB", provider: "CPCB", distanceKm: 2.8 },
          },
        ],
      },
      modeled: {
        status: "available",
        readings: [
          { pollutant: "pm25", value: 120, unit: "µg/m³", timestamp: "2026-11-28T09:00:00Z", freshness: "recent" },
        ],
      },
    };
    const partialSummary = summarizeDataFreshness(partialStationAir, now);
    expect(partialSummary.headline).toBe("Some monitoring station readings are delayed");
    expect(partialSummary.recommendationImpact).toContain("Recent OpenAQ station PM2.5 measurement remains active");
    expect(partialSummary.excludedItems).toEqual(["PM10 (station)"]);

    const futureOnlyAir: AirQuality = {
      city: baseCity,
      measured: {
        status: "available",
        readings: [
          {
            pollutant: "pm25",
            value: 50,
            unit: "µg/m³",
            timestamp: "2026-11-28T12:00:00Z",
            freshness: "future",
            station: { id: 1, name: "Future Station", provider: "CPCB", distanceKm: 1.0 },
          },
        ],
      },
      modeled: { status: "no-data", readings: [] },
    };
    const futureSummary = summarizeDataFreshness(futureOnlyAir, now);
    expect(futureSummary.tone).toBe("destructive");
    expect(futureSummary.recommendationImpact).toContain("general daily precautions");

    const unavailableAir: AirQuality = {
      city: baseCity,
      measured: { status: "unavailable", readings: [] },
      modeled: { status: "unavailable", readings: [] },
    };
    const unavailableSummary = summarizeDataFreshness(unavailableAir, now);
    expect(unavailableSummary.shouldShow).toBe(true);
    expect(unavailableSummary.headline).toBe("Current outdoor readings are unavailable");
    expect(unavailableSummary.messages.join(" ")).toContain("temporarily unavailable");
  });

  it("resolves nearest supported metro only within 50 km", () => {
    const nearDelhi = findNearestSupportedMetro(28.61, 77.21);
    expect(nearDelhi.metro.name).toBe("Delhi");
    expect(nearDelhi.withinRange).toBe(true);

    const chanderi = findNearestSupportedMetro(24.715, 78.138);
    expect(chanderi.withinRange).toBe(false);
  });

  it("derives household circumstance tags and covers all action benefits", () => {
    const childProfile: Profile = {
      members: ["Children"],
      commute: "Car or two-wheeler",
      priority: "Flexible errands",
    };
    const commuterProfile: Profile = {
      members: ["Working adults"],
      commute: "Public transport",
      priority: "Lower-emission travel",
    };
    const plan: Plan = {
      source: "gemini",
      basis: "recent-station",
      actions: {
        routine: { id: "indoorPlay", title: "T", why: "W" },
        indoor: { id: "playSpace", title: "T", why: "W" },
        travel: { id: "combine", title: "T", why: "W" },
      },
    };

    expect(getRelevantCircumstances("indoor", childProfile, plan)).toContain("Children at home");
    expect(getRelevantCircumstances("travel", commuterProfile, plan)).toContain("Public transport");
    expect(PLAN_BASIS_COPY["recent-station"]).toContain("OpenAQ");
    expect(PLAN_BASIS_COPY["recent-model"]).toContain("CAMS");
    expect(ACTION_BENEFIT_SUMMARY.playSpace).toBeTruthy();
    expect(ACTION_BENEFIT_SUMMARY.transitErrands).toBeTruthy();
  });

  it("classifies rate-limit, timeout, unavailable, network, and server plan errors clearly", () => {
    const rateLimit = classifyActionPlanError(
      new ApiRequestError("Too many requests", {
        status: 429,
        kind: "rate-limit",
        retryAfter: "45",
      })
    );
    expect(rateLimit.kind).toBe("rate-limit");
    expect(rateLimit.title).toContain("Too many requests");
    expect(rateLimit.guidance).toContain("45 seconds");

    const timeout = classifyActionPlanError(
      new ApiRequestError("Gateway timeout", { status: 504, kind: "timeout" })
    );
    expect(timeout.kind).toBe("timeout");
    expect(timeout.title).toContain("timed out");
    expect(timeout.guidance).toContain("Retry action plan");

    const unavailable = classifyActionPlanError(
      new ApiRequestError("AI plans are unavailable until the server is configured for Gemini.", {
        status: 503,
        kind: "unavailable",
      })
    );
    expect(unavailable.kind).toBe("unavailable");
    expect(unavailable.guidance).toContain("remain available");

    const network = classifyActionPlanError(new TypeError("Failed to fetch"));
    expect(network.kind).toBe("network");
    expect(network.title).toBe("Connection interrupted");

    const server = classifyActionPlanError(
      new ApiRequestError("An AI plan could not be generated. Try again shortly.", {
        status: 502,
        kind: "server",
      })
    );
    expect(server.kind).toBe("server");
    expect(server.message).toBe("An AI plan could not be generated. Try again shortly.");
  });

  it("recalculates reading freshness across 3h and 24h thresholds as time advances", () => {
    const observedIso = "2026-11-28T06:00:00Z";
    const observedMs = Date.parse(observedIso);

    expect(classifyReadingFreshness(observedIso, observedMs + 2.9 * 3_600_000)).toBe("recent");
    expect(classifyReadingFreshness(observedIso, observedMs + 3.1 * 3_600_000)).toBe("delayed");
    expect(classifyReadingFreshness(observedIso, observedMs + 24.1 * 3_600_000)).toBe("stale");
    expect(classifyReadingFreshness(observedIso, observedMs - 60_000)).toBe("future");

    const originallyRecentAir: AirQuality = {
      city: baseCity,
      measured: {
        status: "available",
        readings: [
          {
            pollutant: "pm25",
            value: 112,
            unit: "µg/m³",
            timestamp: observedIso,
            freshness: "recent",
            station: { id: 8118, name: "ITO, New Delhi - CPCB", provider: "CPCB", distanceKm: 2.8 },
          },
        ],
      },
      modeled: { status: "no-data", readings: [] },
    };

    expect(summarizeDataFreshness(originallyRecentAir, observedMs + 30 * 60_000).shouldShow).toBe(false);

    const agedSummary = summarizeDataFreshness(originallyRecentAir, observedMs + 3.5 * 3_600_000);
    expect(agedSummary.shouldShow).toBe(true);
    expect(agedSummary.headline).toBe("Nearby monitoring station readings are delayed");
    expect(agedSummary.details[0]?.freshness).toBe("delayed");
    expect(agedSummary.details[0]?.excluded).toBe(true);

    // Authoritative plan provenance preserves original grounding-time freshness even after 3h passes
    const provenanceSummary = summarizeDataFreshness(
      originallyRecentAir,
      observedMs + 2.9 * 3_600_000,
      { useStoredFreshness: true }
    );
    expect(provenanceSummary.shouldShow).toBe(false);

    const arrivalLaterSummary = summarizeDataFreshness(
      originallyRecentAir,
      observedMs + 3.1 * 3_600_000,
      { useStoredFreshness: true }
    );
    expect(arrivalLaterSummary.shouldShow).toBe(false);
  });
});
