import "server-only";
import { z } from "zod";
import { cityIdSchema, type City } from "@/lib/contracts";
import { findIndianStateMatch, resolveCanonicalStateRegion } from "@/lib/india-states";
import { getJson, ProviderError } from "./http";

const base = "https://geocoding-api.open-meteo.com/v1/";
const location = z.object({
  id: cityIdSchema,
  name: z.string().min(1),
  admin1: z.string().nullish(),
  admin2: z.string().nullish(),
  admin3: z.string().nullish(),
  admin3_id: z.number().int().nonnegative().nullish(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  country_code: z.string(),
  feature_code: z.string().optional(),
  population: z.number().nonnegative().nullish(),
});

type Location = z.infer<typeof location>;

const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();

function normalizeRegionName(value: string): string {
  const normalized = normalize(value).replace(/&/g, " and ").replace(/\s+/g, " ");
  return resolveCanonicalStateRegion(normalized) ?? normalized;
}

interface CityQueryAlias {
  providerName: string;
  canonicalNames: readonly string[];
}

const CITY_QUERY_ALIASES = new Map<string, CityQueryAlias>([
  // Goa aliases (preserved)
  ["panaji", { providerName: "Panjim", canonicalNames: ["panaji", "panjim"] }],
  ["panjim", { providerName: "Panjim", canonicalNames: ["panaji", "panjim"] }],
  ["margao", { providerName: "Madgaon", canonicalNames: ["margao", "madgaon"] }],
  ["madgaon", { providerName: "Madgaon", canonicalNames: ["margao", "madgaon"] }],
  // Pan-India city renames and alternative spellings verified against Open-Meteo GeoNames
  ["bangalore", { providerName: "Bengaluru", canonicalNames: ["bengaluru", "bangalore"] }],
  ["bombay", { providerName: "Mumbai", canonicalNames: ["mumbai", "bombay"] }],
  ["calcutta", { providerName: "Kolkata", canonicalNames: ["kolkata", "calcutta"] }],
  ["madras", { providerName: "Chennai", canonicalNames: ["chennai", "madras"] }],
  ["cochin", { providerName: "Kochi", canonicalNames: ["kochi", "cochin"] }],
  ["trivandrum", { providerName: "Thiruvananthapuram", canonicalNames: ["thiruvananthapuram", "trivandrum"] }],
  ["pondicherry", { providerName: "Puducherry", canonicalNames: ["puducherry", "pondicherry"] }],
  ["vishakhapatnam", { providerName: "Visakhapatnam", canonicalNames: ["visakhapatnam", "vishakhapatnam"] }],
  ["vizag", { providerName: "Visakhapatnam", canonicalNames: ["visakhapatnam", "vizag", "vishakhapatnam"] }],
  ["gurgaon", { providerName: "Gurugram", canonicalNames: ["gurugram", "gurgaon"] }],
  ["banaras", { providerName: "Varanasi", canonicalNames: ["varanasi", "banaras", "benares"] }],
  ["benares", { providerName: "Varanasi", canonicalNames: ["varanasi", "banaras", "benares"] }],
  ["baroda", { providerName: "Vadodara", canonicalNames: ["vadodara", "baroda"] }],
  ["poona", { providerName: "Pune", canonicalNames: ["pune", "poona"] }],
  ["allahabad", { providerName: "Prayagraj", canonicalNames: ["prayagraj", "allahabad"] }],
  ["ahmadabad", { providerName: "Ahmedabad", canonicalNames: ["ahmedabad", "ahmadabad"] }],
  ["dharamshala", { providerName: "Dharamsala", canonicalNames: ["dharamshala", "dharamsala"] }],
  ["sri vijaya puram", { providerName: "Port Blair", canonicalNames: ["port blair", "sri vijaya puram"] }],
]);

function resolveAliasQuery(query: string) {
  const commaParts = query.split(",").map((part) => part.trim()).filter(Boolean);
  const rawCity = commaParts[0] ?? query;
  const qualifierParts = commaParts.slice(1);
  const stateParts =
    qualifierParts.length > 1 && normalize(qualifierParts[qualifierParts.length - 1]) === "india"
      ? qualifierParts.slice(0, -1)
      : qualifierParts.length === 1 && normalize(qualifierParts[0]) === "india"
        ? []
        : qualifierParts;

  const cityTerm = normalize(rawCity);
  const qualifierTerm = normalize(stateParts.join(" "));
  const qualifierRegion = qualifierTerm ? resolveCanonicalStateRegion(qualifierTerm) : null;
  const alias = CITY_QUERY_ALIASES.get(cityTerm);

  if (alias && (!qualifierTerm || qualifierRegion !== null)) {
    return {
      providerQuery: alias.providerName,
      fallbackProviderQuery: null as string | null,
      matchTerms: alias.canonicalNames,
      requiredRegion: qualifierRegion,
    };
  }

  return {
    providerQuery:
      qualifierRegion && qualifierTerm !== qualifierRegion
        ? rawCity
        : query,
    fallbackProviderQuery:
      qualifierRegion && qualifierTerm === qualifierRegion && rawCity.toLowerCase() !== query.toLowerCase()
        ? rawCity
        : null,
    matchTerms: [cityTerm],
    requiredRegion: qualifierRegion,
  };
}

function cityFrom(result: Location): City {
  const { id, name, admin1, latitude, longitude } = result;
  return { id, name, region: admin1 ?? null, latitude, longitude };
}

function labelKey(place: Location) {
  return normalize(place.name) + "|" + normalize(place.admin1 ?? "");
}

function separationKm(a: Location, b: Location) {
  const radians = Math.PI / 180;
  const averageLatitude = (a.latitude + b.latitude) / 2 * radians;
  return 6371 * radians * Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos(averageLatitude));
}

function isDuplicate(a: Location, b: Location) {
  if (a.id === b.id) return true;
  if (labelKey(a) !== labelKey(b)) return false;
  const distance = separationKm(a, b);
  return distance <= 0.1 || (Boolean(a.admin3_id) && a.admin3_id === b.admin3_id && distance <= 2);
}

export async function searchCities(query: string): Promise<City[]> {
  const { providerQuery, fallbackProviderQuery, matchTerms, requiredRegion } = resolveAliasQuery(query);
  const stateMatch = findIndianStateMatch(query);
  const expectedState = stateMatch ? normalizeRegionName(stateMatch.name) : requiredRegion;

  const queryProvider = async (name: string) => {
    const url = new URL("search", base);
    url.search = new URLSearchParams({ name, count: "30", language: "en", countryCode: "IN" }).toString();
    const { results } = z.object({ results: z.array(z.unknown()).default([]) }).parse(await getJson(url));
    return results;
  };

  let rawResults = await queryProvider(providerQuery);
  if (!rawResults.length && fallbackProviderQuery) {
    rawResults = await queryProvider(fallbackProviderQuery);
  }

  const exact = (place: Location) => Number(matchTerms.includes(normalize(place.name)));
  const prefix = (place: Location) =>
    Number(matchTerms.some((term) => normalize(place.name).startsWith(term)));
  const candidates = rawResults.flatMap((row) => {
    const parsed = location.safeParse(row);
    if (!parsed.success) return [];
    const place = parsed.data;
    if (place.country_code !== "IN" || (place.feature_code && !place.feature_code.startsWith("PPL"))) return [];
    if (expectedState && normalizeRegionName(place.admin1 ?? "") !== expectedState) return [];
    return [place];
  }).sort((a, b) => exact(b) - exact(a) || prefix(b) - prefix(a) || (b.population ?? 0) - (a.population ?? 0));

  const distinct: Location[] = [];
  for (const place of candidates) {
    if (!distinct.some((kept) => isDuplicate(place, kept))) distinct.push(place);
  }

  return distinct.slice(0, 10).map((place) => {
    const city = cityFrom(place);
    if (!distinct.some((other) => other.id !== place.id && labelKey(other) === labelKey(place))) return city;
    const locality = [...new Set([place.admin3, place.admin2].filter((name): name is string => Boolean(name)))].join(", ");
    return locality ? { ...city, locality } : city;
  });
}

export async function resolveCity(id: number): Promise<City | null> {
  const url = new URL("get", base);
  url.searchParams.set("id", String(id));
  try {
    const data = location.parse(await getJson(url));
    if (data.country_code !== "IN" || data.id !== id) return null;
    return cityFrom(data);
  } catch (error) {
    if (error instanceof ProviderError && (error.status === 400 || error.status === 404)) return null;
    throw error;
  }
}

