import { pollutantNames, type AirQuality, type DataSource, type Freshness, type Pollutant } from "./contracts";
import { classifyReadingFreshness } from "./freshness";
import { formatIstTimestamp, formatRelativeAge } from "./formatting";

export const FRESHNESS_CATEGORIES = [
  { label: "Recent", threshold: "Up to 3 hours", role: "Eligible when generating a new plan." },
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
      "Because no recent station measurements or regional estimates are available, a new plan would use general daily precautions.";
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
    recommendationImpact = `${exclusionPrefix} excluded when generating a new plan. Recent OpenAQ station ${activeLabels} ${recentMeasured.length === 1 ? "measurement remains" : "measurements remain"} active for recommendations.`;
  } else if (recentModeled.length > 0) {
    recommendationImpact = `${exclusionPrefix} excluded when generating a new plan. Because no recent station readings are available, a new plan would use recent Open-Meteo / CAMS regional estimates instead.`;
  } else {
    recommendationImpact = `${exclusionPrefix} excluded when generating a new plan. Without recent station or regional model data, a new plan would use general daily precautions.`;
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
