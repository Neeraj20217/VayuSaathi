import { z } from "zod";
import { cityIdSchema } from "./contracts";

const city = z.object({
  id: cityIdSchema, name: z.string().min(1), region: z.string().nullable(),
  locality: z.string().optional(),
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
});
export const citySearchResponse = z.object({ cities: z.array(city) });

const reading = z.object({
  pollutant: z.enum(["pm25", "pm10"]), value: z.number().nonnegative(), unit: z.literal("µg/m³"),
  timestamp: z.iso.datetime({ offset: true }), freshness: z.enum(["recent", "delayed", "stale", "future"]),
});
const station = z.object({
  id: z.number().int().positive(), name: z.string().min(1), provider: z.string().min(1),
  distanceKm: z.number().nonnegative(),
});
const source = z.object({ status: z.enum(["available", "no-data", "partial", "unavailable", "unconfigured"]) });
function consistentReadings(source: { status: string; readings: { pollutant: string }[] }) {
  const hasReadings = source.status === "available" || source.status === "partial";
  return hasReadings === (source.readings.length > 0) &&
    new Set(source.readings.map((item) => item.pollutant)).size === source.readings.length;
}
const airQuality = z.object({
  city,
  measured: source.extend({ readings: z.array(reading.extend({ station })) }).refine(consistentReadings),
  modeled: source.extend({ readings: z.array(reading.extend({ station: z.never().optional() })) }).refine(consistentReadings),
});

export function airQualityResponse(cityId: number) {
  return airQuality.refine((air) => air.city.id === cityId);
}

const action = z.object({ id: z.string().min(1), title: z.string().min(1), why: z.string().min(1) });
const plan = z.object({
  source: z.enum(["gemini", "fallback"]), basis: z.enum(["recent-station", "recent-model", "limited"]),
  evaluatedAt: z.number().nonnegative().optional(),
  actions: z.object({ routine: action, indoor: action, travel: action }),
});

export function planResponse(cityId: number) {
  return z.object({ air: airQualityResponse(cityId), plan });
}
