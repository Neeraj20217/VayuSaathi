import {
  pollutantNames,
  type AirQuality,
  type DataSource,
  type Freshness,
  type Plan,
  type Pollutant,
  type Profile,
} from "@/lib/contracts";

export const POPULAR_METROS = [
  { name: "Delhi", query: "Delhi", code: "DEL", region: "National Capital Territory of Delhi", lat: 28.65, lon: 77.23 },
  { name: "Mumbai", query: "Mumbai", code: "BOM", region: "Maharashtra", lat: 18.97, lon: 72.82 },
  { name: "Kolkata", query: "Kolkata", code: "CCU", region: "West Bengal", lat: 22.57, lon: 88.36 },
  { name: "Bengaluru", query: "Bengaluru", code: "BLR", region: "Karnataka", lat: 12.98, lon: 77.59 },
  { name: "Hyderabad", query: "Hyderabad", code: "HYD", region: "Telangana", lat: 17.38, lon: 78.47 },
] as const;

export type LocationOrigin = "default" | "selected" | "detected";

export type AppViewTab = "assistant" | "about-data" | "health-guide";

const istFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function formatIstTimestamp(isoTimestamp: string): string {
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) return "Timestamp unavailable";
  return `${istFormatter.format(new Date(parsed))} IST`;
}

export function formatConcentration(value: number): string {
  return value.toFixed(1);
}

export function formatRelativeAge(isoTimestamp: string, now: number = Date.now()): string {
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) return "at an unknown time";
  const ageMs = now - parsed;
  if (ageMs < 0) return "with a future timestamp";

  const minuteMs = 60_000;
  const hourMs = 3_600_000;
  const dayMs = 86_400_000;

  if (ageMs < minuteMs) return "just now";
  if (ageMs < hourMs) {
    const mins = Math.floor(ageMs / minuteMs);
    return `${mins} ${mins === 1 ? "minute" : "minutes"} ago`;
  }
  if (ageMs < dayMs) {
    const hours = Math.floor(ageMs / hourMs);
    const mins = Math.floor((ageMs % hourMs) / minuteMs);
    if (hours === 3 && ageMs > 3 * hourMs) {
      return mins > 0
        ? `3 hours ${mins} ${mins === 1 ? "minute" : "minutes"} ago`
        : "just over 3 hours ago";
    }
    const rounded = Math.round(ageMs / hourMs);
    const displayHours = rounded === 24 ? 23 : Math.max(1, rounded);
    return `${displayHours} ${displayHours === 1 ? "hour" : "hours"} ago`;
  }
  if (ageMs < 48 * hourMs) {
    const hours = Math.floor(ageMs / hourMs);
    const mins = Math.floor((ageMs % hourMs) / minuteMs);
    if (hours === 24 && ageMs > dayMs) {
      return mins > 0 ? "over 24 hours ago" : "just over 24 hours ago";
    }
    return `${hours} hours ago`;
  }
  const days = Math.floor(ageMs / dayMs);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Re-evaluates a reading's freshness classification from its ISO timestamp against `now`
 * using VayuSaathi's preserved 3-hour (recent) and 24-hour (delayed) thresholds.
 */
export function classifyReadingFreshness(
  timestamp: string,
  now: number = Date.now(),
  fallback: Freshness = "stale"
): Freshness {
  const parsed = Date.parse(timestamp);
  if (Number.isNaN(parsed)) return fallback;
  const age = now - parsed;
  if (age < 0) return "future";
  if (age <= 3 * HOUR_MS) return "recent";
  if (age <= DAY_MS) return "delayed";
  return "stale";
}

export const FRESHNESS_CATEGORIES = [
  { label: "Recent", threshold: "Up to 3 hours", role: "Used for your personalized action plan." },
  {
    label: "Delayed",
    threshold: "More than 3 hours and up to 24 hours",
    role: "Shown for context; excluded from recommendations.",
  },
  {
    label: "Stale",
    threshold: "More than 24 hours",
    role: "Shown for context; excluded from recommendations.",
  },
] as const;

export const FRESHNESS_META: Record<
  Freshness,
  {
    label: string;
    tone: "recent" | "delayed" | "stale" | "future";
  }
> = {
  recent: { label: "Recent", tone: "recent" },
  delayed: { label: "Delayed", tone: "delayed" },
  stale: { label: "Outdated", tone: "stale" },
  future: { label: "Future-dated", tone: "future" },
};

export interface FreshnessItemDetail {
  pollutant: Pollutant;
  pollutantLabel: string;
  sourceKind: "station" | "model";
  sourceLabel: string;
  stationName?: string;
  providerName?: string;
  distanceKm?: number;
  freshness: Freshness;
  recordedAtIst: string;
  ageDescription: string;
  excluded: boolean;
}

export interface DataFreshnessSummary {
  shouldShow: boolean;
  tone: "warning" | "destructive";
  headline: string;
  details: FreshnessItemDetail[];
  reason: string;
  recommendationImpact: string;
  camsStatusMessage: string | null;
  messages: string[];
  excludedItems: string[];
}

export function summarizeDataFreshness(
  air: AirQuality,
  now: number = Date.now(),
  options?: { useStoredFreshness?: boolean }
): DataFreshnessSummary {
  const useStoredFreshness = options?.useStoredFreshness === true;
  const withResolvedFreshness = <T extends { reading: AirQuality["measured"]["readings"][number] }>(
    item: T
  ) => ({
    ...item,
    reading: {
      ...item.reading,
      freshness: useStoredFreshness
        ? item.reading.freshness
        : classifyReadingFreshness(item.reading.timestamp, now, item.reading.freshness),
    },
  });

  const measuredEntries = air.measured.readings
    .map((r) => ({ reading: r, source: "station" as const }))
    .map(withResolvedFreshness);
  const modeledEntries = air.modeled.readings
    .map((r) => ({ reading: r, source: "estimate" as const }))
    .map(withResolvedFreshness);

  const labeled = [...measuredEntries, ...modeledEntries];

  if (labeled.length === 0) {
    const stationNote =
      air.measured.status === "no-data"
        ? "No OpenAQ monitoring stations within 25 km reported PM2.5 or PM10 readings."
        : air.measured.status === "unconfigured"
          ? "Nearby OpenAQ monitoring station access is not configured on this server."
          : "Nearby OpenAQ monitoring station data is temporarily unavailable.";
    const modelNote =
      air.modeled.status === "unavailable"
        ? "Open-Meteo / CAMS regional estimates are also temporarily unavailable."
        : "No Open-Meteo / CAMS regional estimates were returned for this location.";
    const recommendationImpact =
      "Because no recent station measurements or regional estimates are available, your action plan relies on general daily precautions.";
    return {
      shouldShow: true,
      tone: "warning",
      headline: "Current outdoor readings are unavailable",
      details: [],
      reason: `${stationNote} ${modelNote}`,
      recommendationImpact,
      camsStatusMessage: null,
      messages: [stationNote, modelNote, recommendationImpact],
      excludedItems: [],
    };
  }

  const nonRecent = labeled.filter(({ reading }) => reading.freshness !== "recent");
  if (nonRecent.length === 0) {
    return {
      shouldShow: false,
      tone: "warning",
      headline: "",
      details: [],
      reason: "",
      recommendationImpact: "",
      camsStatusMessage: null,
      messages: [],
      excludedItems: [],
    };
  }

  const delayed = nonRecent.filter(({ reading }) => reading.freshness === "delayed");
  const stale = nonRecent.filter(({ reading }) => reading.freshness === "stale");
  const future = nonRecent.filter(({ reading }) => reading.freshness === "future");

  const hasStationIssues = nonRecent.some(({ source }) => source === "station");
  const hasModelIssues = nonRecent.some(({ source }) => source === "estimate");

  let headline = "Some air-quality readings are delayed";
  if (future.length > 0 && delayed.length === 0 && stale.length === 0) {
    headline = "Unverified future-dated timestamps detected";
  } else if (stale.length > 0 && delayed.length === 0 && future.length === 0) {
    headline =
      hasStationIssues && !hasModelIssues
        ? "Nearby monitoring station readings are outdated"
        : "Some air-quality readings are outdated";
  } else if (stale.length > 0 || future.length > 0) {
    headline = "Some air-quality readings are delayed or outdated";
  } else if (hasStationIssues && !hasModelIssues) {
    headline =
      nonRecent.length === air.measured.readings.length
        ? "Nearby monitoring station readings are delayed"
        : "Some monitoring station readings are delayed";
  }

  const details: FreshnessItemDetail[] = nonRecent.map(({ reading, source }) => {
    const isStation = source === "station";
    return {
      pollutant: reading.pollutant,
      pollutantLabel: pollutantNames[reading.pollutant],
      sourceKind: isStation ? "station" : "model",
      sourceLabel: isStation ? "OpenAQ monitoring station" : "Open-Meteo / CAMS regional model",
      stationName: reading.station?.name,
      providerName: reading.station?.provider,
      distanceKm: reading.station?.distanceKm,
      freshness: reading.freshness,
      recordedAtIst: formatIstTimestamp(reading.timestamp),
      ageDescription: formatRelativeAge(reading.timestamp, now),
      excluded: true,
    };
  });

  let reason: string;
  if (future.length > 0 && delayed.length === 0 && stale.length === 0) {
    reason =
      "One or more upstream records carry a timestamp ahead of the current clock, so they cannot be verified.";
  } else if (hasStationIssues && hasModelIssues) {
    reason =
      "Monitoring stations and regional atmospheric model feeds update on independent schedules, so newer measurements may not yet be available. This reflects provider reporting cadence rather than an application error.";
  } else if (hasStationIssues) {
    reason =
      "Monitoring stations and partner agencies report at different intervals, so newer measurements may not yet be available. This reflects provider reporting cadence rather than an application error.";
  } else {
    reason =
      "The regional atmospheric model updates on its own forecast cycle, so the latest grid estimate is older than the 3-hour window.";
  }

  const recentMeasured = measuredEntries
    .map((entry) => entry.reading)
    .filter((reading) => reading.freshness === "recent");
  const recentModeled = modeledEntries
    .map((entry) => entry.reading)
    .filter((reading) => reading.freshness === "recent");
  const subjectPrefix =
    nonRecent.length === 1 ? "This older reading is" : "These older readings are";
  const futureOnlyPrefix =
    nonRecent.length === 1
      ? "This unverified reading is"
      : "These unverified readings are";
  const exclusionPrefix =
    future.length === nonRecent.length ? futureOnlyPrefix : subjectPrefix;

  let recommendationImpact: string;
  if (recentMeasured.length > 0) {
    const activeLabels = recentMeasured.map((r) => pollutantNames[r.pollutant]).join(" and ");
    recommendationImpact = `${exclusionPrefix} excluded from your personalized action plan. Recent OpenAQ station ${activeLabels} ${recentMeasured.length === 1 ? "measurement remains" : "measurements remain"} active for recommendations.`;
  } else if (recentModeled.length > 0) {
    recommendationImpact = `${exclusionPrefix} excluded from your personalized action plan. Because no recent station readings are available, your action plan uses recent Open-Meteo / CAMS regional estimates instead.`;
  } else {
    recommendationImpact = `${exclusionPrefix} excluded from your personalized action plan. Without recent station or regional model data, recommendations fall back to general daily precautions.`;
  }

  let camsStatusMessage: string | null = null;
  if (recentModeled.length > 0) {
    const camsLabels = recentModeled.map((r) => pollutantNames[r.pollutant]).join(" and ");
    camsStatusMessage =
      recentMeasured.length > 0
        ? `Recent Open-Meteo / CAMS regional estimates (${camsLabels}) also remain available below for wider area context.`
        : `Recent Open-Meteo / CAMS regional estimates (${camsLabels}) remain available below.`;
  } else if (air.modeled.readings.length > 0) {
    camsStatusMessage =
      "Open-Meteo / CAMS regional estimates are also older than 3 hours and are excluded from recommendations.";
  } else {
    camsStatusMessage = "Recent Open-Meteo / CAMS regional estimates are unavailable right now.";
  }

  const detailMessages = details.map((detail) => {
    if (detail.freshness === "future") {
      return detail.sourceKind === "station" && detail.stationName
        ? `OpenAQ ${detail.pollutantLabel} at ${detail.stationName} carries an unverified future timestamp (${detail.recordedAtIst}).`
        : `Open-Meteo / CAMS ${detail.pollutantLabel} regional estimate carries an unverified future timestamp (${detail.recordedAtIst}).`;
    }
    if (detail.sourceKind === "station") {
      const stationPart = detail.stationName
        ? detail.providerName
          ? ` at ${detail.stationName} (${detail.providerName})`
          : ` at ${detail.stationName}`
        : "";
      return `The latest available OpenAQ ${detail.pollutantLabel} measurement${stationPart} was recorded ${detail.ageDescription} (${detail.recordedAtIst}).`;
    }
    return `The latest Open-Meteo / CAMS ${detail.pollutantLabel} regional estimate is valid for ${detail.recordedAtIst} (${detail.ageDescription}).`;
  });

  const excludedItems = nonRecent.map(
    ({ reading, source }) => `${pollutantNames[reading.pollutant]} (${source})`
  );

  return {
    shouldShow: true,
    tone: future.length > 0 && stale.length === 0 && delayed.length === 0 ? "destructive" : "warning",
    headline,
    details,
    reason,
    recommendationImpact,
    camsStatusMessage,
    messages: [
      ...detailMessages,
      reason,
      recommendationImpact,
      ...(camsStatusMessage ? [camsStatusMessage] : []),
    ],
    excludedItems,
  };
}

export const POLLUTANT_EXPLANATIONS: Record<
  Pollutant,
  {
    shortName: string;
    fullName: string;
    summary: string;
  }
> = {
  pm25: {
    shortName: "PM2.5",
    fullName: "Fine particles (2.5 µm or smaller)",
    summary: "Tiny airborne particles small enough to reach deep into the lungs.",
  },
  pm10: {
    shortName: "PM10",
    fullName: "Inhalable particles (10 µm or smaller)",
    summary: "Coarser dust and smoke particles, including road dust and PM2.5.",
  },
};

export function getDataSourceMessage(kind: "measured" | "modeled", status: DataSource["status"]): string | null {
  switch (status) {
    case "available":
      return null;
    case "no-data":
      return kind === "measured"
        ? "No monitoring stations within 25 km returned usable readings."
        : "No regional estimates were returned for this location.";
    case "unavailable":
      return kind === "measured"
        ? "Nearby monitoring station data is temporarily unavailable."
        : "Regional model estimates are temporarily unavailable.";
    case "unconfigured":
      return "Nearby monitoring station data is not configured on this server.";
    case "partial":
      return "Some nearby station sensors did not respond. Available readings are shown below.";
  }
}

export function findNearestSupportedMetro(latitude: number, longitude: number) {
  let closest: (typeof POPULAR_METROS)[number] = POPULAR_METROS[0];
  let minDistanceKm = Infinity;
  const radians = Math.PI / 180;

  for (const metro of POPULAR_METROS) {
    const meanLatitude = ((metro.lat + latitude) / 2) * radians;
    const distance =
      6371 *
      radians *
      Math.hypot(metro.lat - latitude, (metro.lon - longitude) * Math.cos(meanLatitude));
    if (distance < minDistanceKm) {
      minDistanceKm = distance;
      closest = metro;
    }
  }

  return { metro: closest, distanceKm: minDistanceKm, withinRange: minDistanceKm <= 50 };
}

export const PLAN_BASIS_COPY: Record<Plan["basis"], string> = {
  "recent-station": "Based on recent readings from nearby monitoring stations (OpenAQ).",
  "recent-model":
    "Based on regional air quality estimates (Open-Meteo / CAMS), because recent station readings were unavailable.",
  limited:
    "Recent local air quality data was unavailable, so recommendations focus on general daily preparation.",
};

export const ACTION_BENEFIT_SUMMARY: Record<string, string> = {
  modelBackup: "Keeps optional activity flexible while you verify local conditions.",
  bundleRoutine: "Can avoid a separate motorized trip.",
  deferErrand: "Can reduce outdoor exposure and avoid a separate trip.",
  indoorPlay: "Helps limit strenuous outdoor exertion when outdoor air quality is poor.",
  indoorBreak: "Helps reduce extra time spent outdoors near particle pollution.",
  checkBefore: "Helps you decide whether to shorten or move optional outdoor activity.",
  workBreak: "Helps keep outdoor breaks flexible when conditions worsen.",
  calmRoute: "Helps lower exposure to heavy roadside vehicle exhaust.",
  exhaust: "Helps vent cooking smoke outdoors before it spreads through the house.",
  smoke: "Helps prevent extra smoke particles from building up indoors.",
  filter: "Helps keep an existing air purifier working as intended.",
  playSpace: "Helps keep children's play away from cooking fumes and indoor smoke.",
  sittingRoom: "Helps keep shared living rooms used by older adults free of smoke.",
  combine: "Helps cut down separate motorised trips and fuel use.",
  shared: "Helps lower vehicle emissions compared with solo trips.",
  noIdle: "Helps avoid unnecessary tailpipe exhaust while parked and waiting.",
  maintain: "Helps continue lower-emission travel instead of adding solo car trips.",
  transitErrands: "Helps avoid separate vehicle trips by pairing errands with regular transit.",
  activeErrands: "Helps replace short motorised errands when outdoor conditions allow.",
};

export function getRelevantCircumstances(
  category: "routine" | "indoor" | "travel",
  profile: Profile,
  plan: Plan
): string[] {
  const tags: string[] = [];

  if (category === "routine") {
    if (profile.members.length > 0) {
      tags.push(...profile.members);
    }
    if (profile.commute === "Walking or cycling") {
      tags.push("Walking or cycling");
    }
    tags.push(profile.priority);
    if (plan.basis === "limited") {
      tags.push("Limited recent data");
    }
  } else if (category === "indoor") {
    if (profile.members.includes("Children")) tags.push("Children at home");
    if (profile.members.includes("Older adults")) tags.push("Older adults at home");
    if (tags.length === 0 && profile.members.length > 0) {
      tags.push(...profile.members);
    }
    tags.push("Indoor air care");
  } else {
    tags.push(profile.commute);
    if (profile.priority === "Lower-emission travel" || profile.priority === "Flexible errands") {
      tags.push(profile.priority);
    }
  }

  return tags;
}

export type ApiRequestErrorKind = "rate-limit" | "timeout" | "unavailable" | "network" | "server";

export class ApiRequestError extends Error {
  status?: number;
  kind: ApiRequestErrorKind;
  retryAfter?: string | null;

  constructor(
    message: string,
    options: { status?: number; kind: ApiRequestErrorKind; retryAfter?: string | null }
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = options.status;
    this.kind = options.kind;
    this.retryAfter = options.retryAfter ?? null;
  }
}

export interface ActionPlanErrorInfo {
  kind: ApiRequestErrorKind;
  title: string;
  message: string;
  guidance: string;
}

function classifyHttpStatus(status: number, message: string): ApiRequestErrorKind {
  if (status === 429 || /rate\s*limit|too many requests|quota|exhausted/i.test(message)) {
    return "rate-limit";
  }
  if (status === 408 || status === 504 || /timed?\s*out|timeout|deadline/i.test(message)) {
    return "timeout";
  }
  if (status === 503 || /not configured|unavailable/i.test(message)) {
    return "unavailable";
  }
  return "server";
}

export function classifyActionPlanError(error: unknown): ActionPlanErrorInfo {
  const rawMessage = error instanceof Error ? error.message.trim() : "";
  const status = error instanceof ApiRequestError ? error.status : undefined;
  const retryAfter = error instanceof ApiRequestError ? error.retryAfter : null;

  let kind: ApiRequestErrorKind =
    error instanceof ApiRequestError ? error.kind : "server";

  if (!(error instanceof ApiRequestError)) {
    if (
      (error instanceof DOMException && error.name === "TimeoutError") ||
      (error instanceof Error && error.name === "TimeoutError") ||
      /timed?\s*out|timeout|deadline/i.test(rawMessage)
    ) {
      kind = "timeout";
    } else if (/rate\s*limit|too many requests|quota|exhausted/i.test(rawMessage)) {
      kind = "rate-limit";
    } else if (
      error instanceof TypeError ||
      /failed to fetch|networkerror|network request failed/i.test(rawMessage)
    ) {
      kind = "network";
    } else if (/not configured|unavailable/i.test(rawMessage)) {
      kind = "unavailable";
    }
  }

  switch (kind) {
    case "rate-limit": {
      const retrySeconds = retryAfter && /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter.trim()) : null;
      const waitAdvice =
        retrySeconds && retrySeconds > 0
          ? `Wait about ${retrySeconds} ${retrySeconds === 1 ? "second" : "seconds"} and try again.`
          : "Wait a short moment before trying again.";
      return {
        kind,
        title: "Too many requests right now",
        message:
          rawMessage ||
          "The recommendation service is temporarily rate-limiting requests.",
        guidance: `${waitAdvice} Your household selections and outdoor air-quality readings remain preserved.`,
      };
    }
    case "timeout":
      return {
        kind,
        title: "Action plan request timed out",
        message:
          rawMessage ||
          "Generating your action plan took longer than expected.",
        guidance:
          "This can happen when upstream air-quality or Gemini services take extra time to respond. Wait a moment and click Retry action plan.",
      };
    case "unavailable":
      return {
        kind,
        title: "Recommendation service unavailable",
        message:
          rawMessage ||
          "AI plans are temporarily unavailable right now.",
        guidance:
          "Outdoor monitoring readings and regional estimates above remain available while AI selection is offline.",
      };
    case "network":
      return {
        kind,
        title: "Connection interrupted",
        message: "Could not reach the recommendation service from your browser.",
        guidance: "Check your internet connection and click Retry action plan.",
      };
    case "server":
    default:
      return {
        kind: status === 429 ? "rate-limit" : "server",
        title: "Could not create your action plan",
        message: rawMessage || "An action plan could not be generated.",
        guidance:
          "Try clicking Retry action plan in a moment. The outdoor readings above remain available.",
      };
  }
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    if (
      (err instanceof DOMException && err.name === "TimeoutError") ||
      (err instanceof Error && err.name === "TimeoutError")
    ) {
      throw new ApiRequestError("The request timed out before the server responded.", {
        kind: "timeout",
      });
    }
    throw new ApiRequestError("Could not reach the server. Check your connection and try again.", {
      kind: "network",
    });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const serverMessage =
      typeof data?.error === "string" && data.error.trim().length > 0
        ? data.error.trim()
        : response.status === 429
          ? "Too many requests were sent in a short time."
          : response.status === 408 || response.status === 504
            ? "The server timed out while generating your request."
            : "The request could not be completed.";
    throw new ApiRequestError(serverMessage, {
      status: response.status,
      kind: classifyHttpStatus(response.status, serverMessage),
      retryAfter: response.headers.get("Retry-After"),
    });
  }
  if (data === null) {
    throw new ApiRequestError("The server returned an unreadable response. Try again.", {
      status: response.status,
      kind: "server",
    });
  }
  return data as T;
}
