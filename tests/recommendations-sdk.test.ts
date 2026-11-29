import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { resolveCityMock, getAirQualityMock } = vi.hoisted(() => ({
  resolveCityMock: vi.fn(),
  getAirQualityMock: vi.fn(),
}));

vi.mock("@/lib/server/geocoding", () => ({
  resolveCity: resolveCityMock,
}));

vi.mock("@/lib/server/air-quality", () => ({
  getAirQuality: getAirQualityMock,
}));

import { POST } from "@/app/api/recommendations/route";
import { generatePlan } from "@/lib/server/recommendations";
import {
  parseGoogleRetryDelay,
  UpstreamRecommendationError,
  validateRetryAfter,
} from "@/lib/server/gemini-transport";
import type { AirQuality, Profile } from "@/lib/contracts";

const sampleAir: AirQuality = {
  city: { id: 1273294, name: "Delhi", region: "National Capital Territory of Delhi", latitude: 28.65, longitude: 77.23 },
  measured: {
    status: "available",
    readings: [
      {
        pollutant: "pm25",
        value: 145,
        unit: "µg/m³",
        timestamp: "2026-11-29T07:00:00Z",
        freshness: "recent",
        station: { id: 1, name: "ITO", provider: "CPCB", distanceKm: 2.1 },
      },
    ],
  },
  modeled: { status: "no-data", readings: [] },
};

const sampleProfile: Profile = {
  members: ["Children"],
  commute: "No regular commute",
  priority: "Flexible errands",
};

describe("real GoogleGenAI SDK timeout and Retry-After handling", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it("maps stalled response body expiration at 20s deadline to HTTP 504 through the real route and SDK", async () => {
    vi.useFakeTimers();
    process.env.GEMINI_API_KEY = "real-sdk-stub-key";
    resolveCityMock.mockResolvedValueOnce(sampleAir.city);
    getAirQualityMock.mockResolvedValueOnce(sampleAir);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const stalledBodyTransport: typeof fetch = vi.fn(async (_input, init) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const onAbort = () => {
            controller.error(new DOMException("The operation was aborted", "AbortError"));
          };
          if (init?.signal?.aborted) {
            onAbort();
          } else {
            init?.signal?.addEventListener("abort", onAbort, { once: true });
          }
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", stalledBodyTransport);

    // Also test generatePlan directly with stalled body transport + signal cleanup verification
    let capturedSignal: AbortSignal | undefined;
    const directSpyTransport: typeof fetch = vi.fn(async (input, init) => {
      capturedSignal = init?.signal ?? undefined;
      return stalledBodyTransport(input, init);
    });

    const directPromise = generatePlan(sampleAir, sampleProfile, "real-sdk-stub-key", {
      transportFetch: directSpyTransport,
    });
    const directAssertion = expect(directPromise).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof UpstreamRecommendationError && err.kind === "timeout"
    );

    const routeReq = new Request("http://127.0.0.1:3001/api/recommendations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cityId: sampleAir.city.id, profile: sampleProfile }),
    });
    const routePromise = POST(routeReq);

    await vi.advanceTimersByTimeAsync(20_005);
    await directAssertion;
    expect(capturedSignal?.aborted).toBe(true);

    const routeRes = await routePromise;
    const routeJson = await routeRes.json();
    expect(routeRes.status).toBe(504);
    expect(routeJson.error).toContain("timed out");

    infoSpy.mockRestore();
  });

  it("maps the real 20-second SDK deadline AbortError to timeout while keeping caller cancellation distinct", async () => {
    vi.useFakeTimers();

    const deadlineTransport: typeof fetch = vi.fn((_input, init) => {
      if (init?.signal?.aborted) {
        return Promise.reject(new DOMException("The operation was aborted", "AbortError"));
      }
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("The operation was aborted", "AbortError")),
          { once: true }
        );
      });
    });

    const timeoutPromise = generatePlan(sampleAir, sampleProfile, "real-sdk-stub-key", {
      transportFetch: deadlineTransport,
    });
    const assertion = expect(timeoutPromise).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof UpstreamRecommendationError && err.kind === "timeout"
    );

    // Just before 20s deadline: still pending
    await vi.advanceTimersByTimeAsync(19_999);
    // Crossing exact 20s SDK deadline triggers AbortError -> classified as timeout (504)
    await vi.advanceTimersByTimeAsync(2);
    await assertion;

    // Contrast: caller-initiated abort must NOT be misclassified as a 504 timeout
    const callerController = new AbortController();
    const callerCancelPromise = generatePlan(sampleAir, sampleProfile, "real-sdk-stub-key", {
      transportFetch: deadlineTransport,
      abortSignal: callerController.signal,
    });
    const cancelAssertion = expect(callerCancelPromise).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof UpstreamRecommendationError && err.kind === "upstream"
    );
    callerController.abort();
    await cancelAssertion;
  });

  it("strictly validates HTTP Retry-After headers separately from Google JSON retryDelay", () => {
    vi.useFakeTimers();
    const baseNow = Date.parse("2026-11-29T10:30:00.000Z");
    vi.setSystemTime(baseNow);

    expect(validateRetryAfter("42")).toBe(42);
    expect(validateRetryAfter("99999")).toBe(3600);
    expect(validateRetryAfter("Sun, 29 Nov 2026 10:31:30 GMT")).toBe(90);

    // Malformed / non-RFC HTTP Retry-After formats must be rejected
    expect(validateRetryAfter("2099-01-01")).toBeUndefined();
    expect(validateRetryAfter("1.25s")).toBeUndefined();
    expect(validateRetryAfter("42s")).toBeUndefined();
    expect(validateRetryAfter("1.5")).toBeUndefined();
    expect(validateRetryAfter("0")).toBeUndefined();
    expect(validateRetryAfter("-5")).toBeUndefined();
    expect(validateRetryAfter("Sun, 31 Feb 2026 10:31:30 GMT")).toBeUndefined();

    // JSON retryDelay Duration strings remain accepted separately
    expect(parseGoogleRetryDelay("18s")).toBe(18);
    expect(parseGoogleRetryDelay("1.25s")).toBe(2);
    expect(parseGoogleRetryDelay("99999s")).toBe(3600);
  });

  it("captures valid Retry-After and falls back to JSON retryDelay when header is malformed", async () => {
    const validHeaderTransport: typeof fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 429, message: "RESOURCE_EXHAUSTED: quota exceeded" },
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "42" },
        }
      )
    );

    await expect(
      generatePlan(sampleAir, sampleProfile, "real-sdk-stub-key", validHeaderTransport)
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof UpstreamRecommendationError &&
        err.kind === "rate-limit" &&
        err.retryAfterSeconds === 42
    );

    // Malformed HTTP header ("2099-01-01" or "1.25s") + valid JSON retryDelay "18s" -> falls back to 18
    for (const malformedHeader of ["2099-01-01", "1.25s"]) {
      const mixedTransport: typeof fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: "Quota exhausted",
              details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "18s" }],
            },
          }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": malformedHeader,
            },
          }
        )
      );

      await expect(
        generatePlan(sampleAir, sampleProfile, "real-sdk-stub-key", mixedTransport)
      ).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof UpstreamRecommendationError &&
          err.kind === "rate-limit" &&
          err.retryAfterSeconds === 18
      );
    }
  });

  it("preserves concurrent request isolation across overlapping 429 and success responses", async () => {
    let releaseSlow429!: () => void;
    const slow429Transport: typeof fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          releaseSlow429 = () =>
            resolve(
              new Response(JSON.stringify({ error: { code: 429, message: "slow limit" } }), {
                status: 429,
                headers: { "Content-Type": "application/json", "Retry-After": "45" },
              })
            );
        })
    );

    const fast429Transport: typeof fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 429, message: "fast limit" } }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "12" },
      })
    );

    const reqSlow = generatePlan(sampleAir, sampleProfile, "key-slow", slow429Transport);
    const reqFast = generatePlan(sampleAir, sampleProfile, "key-fast", fast429Transport);

    const fastResult = await reqFast.catch((err) => err);
    expect(fastResult).toBeInstanceOf(UpstreamRecommendationError);
    expect((fastResult as UpstreamRecommendationError).retryAfterSeconds).toBe(12);

    releaseSlow429();
    const slowResult = await reqSlow.catch((err) => err);
    expect(slowResult).toBeInstanceOf(UpstreamRecommendationError);
    expect((slowResult as UpstreamRecommendationError).retryAfterSeconds).toBe(45);
  });
});
