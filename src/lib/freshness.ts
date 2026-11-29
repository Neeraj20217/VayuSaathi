import type { Freshness } from "./contracts";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Re-evaluates a reading's freshness classification from its ISO timestamp against `now`
 * using VayuSaathi's preserved 3-hour (recent) and 24-hour (delayed) thresholds.
 */
export function classifyReadingFreshness(
  timestamp: string,
  now: number,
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
