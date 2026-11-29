import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { generateContent, resolveCityMock, getAirQualityMock } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  resolveCityMock: vi.fn(),
  getAirQualityMock: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

vi.mock("@/lib/server/geocoding", () => ({
  resolveCity: resolveCityMock,
}));

vi.mock("@/lib/server/air-quality", () => ({
  getAirQuality: getAirQualityMock,
}));

import { POST } from "@/app/api/recommendations/route";

const sampleCity = {
  id: 1273294,
  name: "Delhi",
  region: "National Capital Territory of Delhi",
  latitude: 28.65195,
  longitude: 77.23149,
};

const sampleAir = {
  city: sampleCity,
  measured: {
    status: "available",
    readings: [
      {
        pollutant: "pm25",
        value: 110,
        unit: "µg/m³",
        timestamp: new Date().toISOString(),
        freshness: "recent",
        station: { id: 1, name: "ITO", provider: "CPCB", distanceKm: 2.1 },
      },
    ],
  },
  modeled: { status: "no-data", readings: [] },
};

const sampleBody = {
  cityId: 1273294,
  profile: {
    members: ["Children"],
    commute: "No regular commute",
    priority: "Flexible errands",
  },
};

function makeRequest(body = sampleBody) {
  return new Request("http://127.0.0.1:3001/api/recommendations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/recommendations error mapping and timing", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  let infoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "super-secret-test-key-value";
    resolveCityMock.mockResolvedValue(sampleCity);
    getAirQualityMock.mockResolvedValue(sampleAir);
    generateContent.mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    infoSpy.mockRestore();
  });

  it("maps confirmed upstream 429 rate-limit errors to HTTP 429 and forwards validated Retry-After", async () => {
    const rateLimitError = Object.assign(new Error("SECRET_KEY_LEAK quota exceeded"), {
      status: 429,
      headers: new Headers({ "Retry-After": "45" }),
    });
    generateContent.mockRejectedValueOnce(rateLimitError);

    const response = await POST(makeRequest());
    const json = await response.json();

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("45");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(json.error).toContain("Too many action plan requests");
    expect(JSON.stringify(json)).not.toContain("SECRET_KEY_LEAK");
    expect(JSON.stringify(json)).not.toContain("super-secret-test-key-value");
  });

  it("ignores unsafe or invalid Retry-After values and accepts numeric retryDelay seconds", async () => {
    generateContent.mockRejectedValueOnce(
      Object.assign(new Error('got status: 429 {"retryDelay":"25s"}'), {
        status: 429,
        headers: { "Retry-After": "invalid\r\ninjection" },
      })
    );

    const response = await POST(makeRequest());
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("25");

    generateContent.mockRejectedValueOnce(
      Object.assign(new Error("limit"), {
        status: 429,
        headers: { "Retry-After": "-10" },
      })
    );

    const invalidRetry = await POST(makeRequest());
    expect(invalidRetry.status).toBe(429);
    expect(invalidRetry.headers.get("Retry-After")).toBeNull();
  });

  it("rejects malformed Retry-After headers such as 2099-01-01 and 1.25s, and falls back to JSON retryDelay 18s", async () => {
    generateContent.mockRejectedValueOnce(
      Object.assign(
        new Error('got status: 429 {"error":{"details":[{"retryDelay":"18s"}]}}'),
        {
          status: 429,
          headers: { "Retry-After": "2099-01-01" },
        }
      )
    );

    const mixedDateResponse = await POST(makeRequest());
    expect(mixedDateResponse.status).toBe(429);
    expect(mixedDateResponse.headers.get("Retry-After")).toBe("18");

    generateContent.mockRejectedValueOnce(
      Object.assign(
        new Error('got status: 429 {"error":{"details":[{"retryDelay":"18s"}]}}'),
        {
          status: 429,
          headers: { "Retry-After": "1.25s" },
        }
      )
    );

    const mixedUnitResponse = await POST(makeRequest());
    expect(mixedUnitResponse.status).toBe(429);
    expect(mixedUnitResponse.headers.get("Retry-After")).toBe("18");

    generateContent.mockRejectedValueOnce(
      Object.assign(new Error("limit"), {
        status: 429,
        headers: { "Retry-After": "2099-01-01" },
      })
    );

    const malformedOnly = await POST(makeRequest());
    expect(malformedOnly.status).toBe(429);
    expect(malformedOnly.headers.get("Retry-After")).toBeNull();
  });

  it("maps confirmed upstream timeouts to HTTP 504 with no raw details", async () => {
    const timeoutErr = new DOMException("Timed out connecting to secret URL", "TimeoutError");
    generateContent.mockRejectedValueOnce(timeoutErr);

    const response = await POST(makeRequest());
    const json = await response.json();

    expect(response.status).toBe(504);
    expect(json.error).toContain("timed out");
    expect(json.error).not.toContain("secret URL");
  });

  it("preserves generic HTTP 502 for unexpected upstream failures", async () => {
    generateContent.mockRejectedValueOnce(new Error("raw stack with api key super-secret-test-key-value"));

    const response = await POST(makeRequest());
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json.error).toBe("An AI plan could not be generated. Try again shortly.");
    expect(JSON.stringify(json)).not.toContain("super-secret-test-key-value");
  });

  it("logs timing breakdown without leaking credentials or household details", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({ routine: "indoorPlay", indoor: "exhaust", travel: "combine" }),
    });

    const response = await POST(makeRequest());
    expect(response.status).toBe(200);

    const timingCall = infoSpy.mock.calls.find(
      (call: unknown[]) => call[0] === "[recommendations:timing]"
    );
    expect(timingCall).toBeTruthy();
    const loggedJson = String(timingCall?.[1] ?? "");
    const parsed = JSON.parse(loggedJson);
    expect(parsed).toMatchObject({
      outcome: "ok",
      status: 200,
      cityId: 1273294,
    });
    expect(typeof parsed.cityResolveMs).toBe("number");
    expect(typeof parsed.airQualityMs).toBe("number");
    expect(typeof parsed.geminiMs).toBe("number");
    expect(typeof parsed.totalMs).toBe("number");
    expect(loggedJson).not.toContain("super-secret-test-key-value");
    expect(loggedJson).not.toContain("Children");
    expect(loggedJson).not.toContain("Flexible errands");

    const responseJson = await response.json();
    expect(typeof responseJson.plan.evaluatedAt).toBe("number");
    expect(getAirQualityMock).toHaveBeenCalledWith(sampleCity, responseJson.plan.evaluatedAt);
  });
});
