import { describe, expect, it } from "vitest";
import { classifyReadingFreshness } from "@/lib/freshness";

const timestamp = "2026-11-28T14:00:00+05:30";
const observedAt = Date.UTC(2026, 10, 28, 8, 30);
const hour = 3_600_000;

describe("shared reading freshness policy", () => {
  it.each([
    [-1, "future"], [0, "recent"], [3 * hour, "recent"],
    [3 * hour + 1, "delayed"], [24 * hour, "delayed"], [24 * hour + 1, "stale"],
  ])("classifies a reading aged %s ms as %s", (age, expected) => {
    expect(classifyReadingFreshness(timestamp, observedAt + age)).toBe(expected);
  });

  it("uses the caller’s fallback for an invalid timestamp", () => {
    expect(classifyReadingFreshness("invalid", observedAt)).toBe("stale");
    expect(classifyReadingFreshness("invalid", observedAt, "delayed")).toBe("delayed");
  });
});
