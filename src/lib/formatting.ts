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
