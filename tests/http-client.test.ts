import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { airQualityResponse } from "@/lib/api-responses";
import { ApiRequestError, requestJson } from "@/lib/http-client";

const sampleSchema = z.object({ ok: z.boolean() });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestJson", () => {
  it("parses and returns schema-validated JSON on 200 OK", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true })));
    await expect(requestJson(sampleSchema, "/api/test")).resolves.toEqual({ ok: true });
  });

  it("re-throws DOMException AbortError unchanged for caller cancellation", async () => {
    const abortErr = new DOMException("The operation was aborted", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abortErr));
    await expect(requestJson(sampleSchema, "/api/test")).rejects.toBe(abortErr);
  });

  it("maps TimeoutError and network TypeError to typed ApiRequestError instances", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("Timed out", "TimeoutError")));
    await expect(requestJson(sampleSchema, "/api/test")).rejects.toMatchObject({
      name: "ApiRequestError",
      kind: "timeout",
    });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(requestJson(sampleSchema, "/api/test")).rejects.toMatchObject({
      name: "ApiRequestError",
      kind: "network",
    });
  });

  it("maps HTTP 429, 504, 503, and 502 responses including Retry-After headers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: "Too many action plan requests right now." },
          { status: 429, headers: { "Retry-After": "45" } }
        )
      )
    );
    const rateErr = await requestJson(sampleSchema, "/api/recommendations").catch((e) => e);
    expect(rateErr).toBeInstanceOf(ApiRequestError);
    expect(rateErr).toMatchObject({
      status: 429,
      kind: "rate-limit",
      retryAfter: "45",
      message: "Too many action plan requests right now.",
    });

    vi.stubGlobal("fetch", vi.fn(async () => new Response("not-json", { status: 504 })));
    await expect(requestJson(sampleSchema, "/api/recommendations")).rejects.toMatchObject({
      status: 504,
      kind: "timeout",
      message: "The server timed out while generating your request.",
    });

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Unavailable" }, { status: 503 })));
    await expect(requestJson(sampleSchema, "/api/recommendations")).rejects.toMatchObject({
      status: 503,
      kind: "unavailable",
    });

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "  Upstream error  " }, { status: 502 })));
    await expect(requestJson(sampleSchema, "/api/recommendations")).rejects.toMatchObject({
      status: 502,
      kind: "server",
      message: "Upstream error",
    });
  });

  it("rejects malformed JSON and schema or city-ID mismatches with a server error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{bad-json", { status: 200 })));
    await expect(requestJson(sampleSchema, "/api/test")).rejects.toMatchObject({
      status: 200,
      kind: "server",
      message: "The server returned an unreadable response. Try again.",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          city: { id: 999, name: "WrongCity", region: null, latitude: 20, longitude: 78 },
          measured: { status: "no-data", readings: [] },
          modeled: { status: "no-data", readings: [] },
        })
      )
    );
    await expect(requestJson(airQualityResponse(1273294), "/api/air-quality?cityId=1273294")).rejects.toMatchObject({
      status: 200,
      kind: "server",
      message: "The server returned an unreadable response. Try again.",
    });
  });
});
