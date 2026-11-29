import { requestSchema } from "@/lib/contracts";
import { getAirQuality } from "@/lib/server/air-quality";
import { resolveCity } from "@/lib/server/geocoding";
import { generatePlan } from "@/lib/server/recommendations";
import { UpstreamRecommendationError } from "@/lib/server/gemini-transport";

const limit = 2048;

async function readProfile(request: Request): Promise<unknown> {
  const stream = request.body?.getReader();
  if (!stream) return null;
  const decoder = new TextDecoder();
  let body = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await stream.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) {
        await stream.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  } finally {
    stream.releaseLock();
  }
}

const roundedMs = (startMs: number) => Math.round((performance.now() - startMs) * 10) / 10;

export async function POST(request: Request) {
  const requestStartMs = performance.now();
  let cityResolveMs: number | null = null;
  let airQualityMs: number | null = null;
  let geminiMs: number | null = null;

  const logTiming = (
    outcome: "ok" | "rate-limit" | "timeout" | "upstream-error" | "not-found" | "bad-request" | "unconfigured",
    status: number,
    cityId?: number
  ) => {
    console.info(
      "[recommendations:timing]",
      JSON.stringify({
        outcome,
        status,
        cityId: cityId ?? null,
        cityResolveMs,
        airQualityMs,
        geminiMs,
        totalMs: roundedMs(requestStartMs),
      })
    );
  };

  const buildHeaders = (extra?: Record<string, string>) => ({
    "Cache-Control": "no-store",
    ...extra,
  });

  const error = (
    message: string,
    status: number,
    extraHeaders?: Record<string, string>
  ) => Response.json({ error: message }, { status, headers: buildHeaders(extraHeaders) });

  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    logTiming("bad-request", 415);
    return error("Send the household choices as JSON.", 415);
  }
  const input = requestSchema.safeParse(await readProfile(request));
  if (!input.success) {
    logTiming("bad-request", 400);
    return error("Choose an Indian city and at least one household member.", 400);
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    logTiming("unconfigured", 503, input.data.cityId);
    return error("AI plans are unavailable until the server is configured for Gemini.", 503);
  }

  try {
    const cityStartMs = performance.now();
    const city = await resolveCity(input.data.cityId);
    cityResolveMs = roundedMs(cityStartMs);
    if (!city) {
      logTiming("not-found", 404, input.data.cityId);
      return error("This Indian location could not be found.", 404);
    }

    const airStartMs = performance.now();
    const evaluatedAt = Date.now();
    const air = await getAirQuality(city, evaluatedAt);
    airQualityMs = roundedMs(airStartMs);

    const geminiStartMs = performance.now();
    try {
      const plan = await generatePlan(air, input.data.profile, key, {
        abortSignal: request.signal,
      });
      geminiMs = roundedMs(geminiStartMs);
      logTiming("ok", 200, input.data.cityId);
      return Response.json(
        { plan: { ...plan, evaluatedAt }, air },
        { headers: buildHeaders() }
      );
    } catch (err) {
      geminiMs = roundedMs(geminiStartMs);
      if (err instanceof UpstreamRecommendationError) {
        if (err.kind === "rate-limit") {
          logTiming("rate-limit", 429, input.data.cityId);
          return error(
            "Too many action plan requests right now. Wait a moment and try again.",
            429,
            err.retryAfterSeconds ? { "Retry-After": String(err.retryAfterSeconds) } : undefined
          );
        }
        if (err.kind === "timeout") {
          logTiming("timeout", 504, input.data.cityId);
          return error("Generating your action plan timed out. Try again shortly.", 504);
        }
      }
      throw err;
    }
  } catch {
    logTiming("upstream-error", 502, input.data.cityId);
    return error("An AI plan could not be generated. Try again shortly.", 502);
  }
}
