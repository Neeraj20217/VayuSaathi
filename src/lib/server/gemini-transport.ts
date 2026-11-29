import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { Action } from "@/lib/contracts";

export class UpstreamRecommendationError extends Error {
  constructor(
    readonly kind: "rate-limit" | "timeout" | "upstream",
    readonly retryAfterSeconds?: number
  ) {
    super(
      kind === "rate-limit"
        ? "Gemini recommendation request was rate-limited."
        : kind === "timeout"
          ? "Gemini recommendation request timed out."
          : "Gemini recommendation request failed."
    );
    this.name = "UpstreamRecommendationError";
  }
}

function readHeaderValue(headers: unknown, targetName: string): string | null {
  if (!headers || typeof headers !== "object") return null;
  if ("get" in headers && typeof (headers as { get?: unknown }).get === "function") {
    const val = (headers as { get: (name: string) => string | null }).get(targetName);
    return typeof val === "string" ? val : null;
  }
  const lower = targetName.toLowerCase();
  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    if (k.toLowerCase() === lower && typeof v === "string") return v;
  }
  return null;
}

const MAX_RETRY_AFTER_SECONDS = 3600;
const GEMINI_TIMEOUT_MS = 20_000;

const HTTP_MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

const IMF_FIXDATE_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function parseStrictHttpDateMs(value: string): number | undefined {
  const match = IMF_FIXDATE_RE.exec(value);
  if (!match) return undefined;
  const [, weekday, ddStr, monStr, yyyyStr, hhStr, minStr, secStr] = match;
  const day = Number(ddStr);
  const month = HTTP_MONTHS[monStr];
  const year = Number(yyyyStr);
  const hour = Number(hhStr);
  const minute = Number(minStr);
  const second = Number(secStr);
  if (month === undefined || hour > 23 || minute > 59 || second > 59) return undefined;

  const utcMs = Date.UTC(year, month, day, hour, minute, second);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month ||
    check.getUTCDate() !== day ||
    WEEKDAY_NAMES[check.getUTCDay()] !== weekday
  ) {
    return undefined;
  }
  return utcMs;
}

/**
 * Validates HTTP Retry-After headers per RFC 9110: either non-negative integer
 * delay-seconds (digits only, > 0) or a valid IMF-fixdate HTTP-date in the future.
 * Rejects decimal/unit suffixes (e.g. "1.25s") and non-HTTP dates (e.g. "2099-01-01").
 */
export function validateRetryAfter(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw <= 0) return undefined;
    return Math.min(MAX_RETRY_AFTER_SECONDS, raw);
  }
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isSafeInteger(seconds) && seconds > 0) {
      return Math.min(MAX_RETRY_AFTER_SECONDS, seconds);
    }
    return undefined;
  }

  const httpDateMs = parseStrictHttpDateMs(trimmed);
  if (httpDateMs !== undefined) {
    const deltaSeconds = Math.ceil((httpDateMs - Date.now()) / 1000);
    if (deltaSeconds > 0) {
      return Math.min(MAX_RETRY_AFTER_SECONDS, deltaSeconds);
    }
  }
  return undefined;
}

/**
 * Parses Google RPC RetryInfo `retryDelay` protobuf Duration strings (e.g. "18s", "1.5s").
 */
export function parseGoogleRetryDelay(raw: unknown): number | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  const match = /^(\d+(?:\.\d+)?)s$/.exec(trimmed);
  if (!match) return undefined;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.ceil(seconds));
}

function extractRetryAfterSeconds(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const obj = error as Record<string, unknown>;
  const headerCandidates: unknown[] = [
    obj.retryAfter,
    readHeaderValue(obj.headers, "retry-after"),
    readHeaderValue((obj.response as Record<string, unknown> | undefined)?.headers, "retry-after"),
  ];
  for (const candidate of headerCandidates) {
    const valid = validateRetryAfter(candidate);
    if (valid !== undefined) return valid;
  }
  if (typeof obj.message === "string") {
    const match = /"retryDelay"\s*:\s*"([^"]+)"/i.exec(obj.message);
    if (match) {
      return parseGoogleRetryDelay(match[1]);
    }
  }
  return undefined;
}

export function classifyUpstreamGeminiError(
  error: unknown,
  options?: number | { observedRetryAfterSeconds?: number; deadlineExpired?: boolean }
): UpstreamRecommendationError {
  if (error instanceof UpstreamRecommendationError) return error;

  const observedRetryAfterSeconds =
    typeof options === "number" ? options : options?.observedRetryAfterSeconds;
  const deadlineExpired = typeof options === "object" && options?.deadlineExpired === true;

  const visited = new Set<unknown>();
  let current: unknown = error;
  let sawAbortError = false;
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const record = current as Record<string, unknown>;
    const status =
      typeof record.status === "number"
        ? record.status
        : typeof record.statusCode === "number"
          ? record.statusCode
          : undefined;
    const name = typeof record.name === "string" ? record.name : "";
    const code = typeof record.code === "string" ? record.code : "";

    if (status === 429) {
      return new UpstreamRecommendationError(
        "rate-limit",
        observedRetryAfterSeconds ?? extractRetryAfterSeconds(record) ?? extractRetryAfterSeconds(error)
      );
    }
    if (
      status === 408 ||
      status === 504 ||
      name === "TimeoutError" ||
      name === "RequestTimeoutError" ||
      name === "APIConnectionTimeoutError" ||
      code === "ETIMEDOUT" ||
      code === "UND_ERR_HEADERS_TIMEOUT" ||
      code === "UND_ERR_CONNECT_TIMEOUT"
    ) {
      return new UpstreamRecommendationError("timeout");
    }
    if (name === "AbortError") {
      sawAbortError = true;
    }
    current = record.cause;
  }

  if (deadlineExpired && sawAbortError) {
    return new UpstreamRecommendationError("timeout");
  }

  return new UpstreamRecommendationError("upstream");
}

export interface GeneratePlanOptions {
  transportFetch?: typeof fetch;
  abortSignal?: AbortSignal;
}

export async function requestGeminiSelection(
  apiKey: string,
  contents: string,
  systemInstruction: string,
  choices: Record<string, readonly Action[]>,
  transportOrOptions?: typeof fetch | GeneratePlanOptions
): Promise<string> {
  const options =
    typeof transportOrOptions === "function"
      ? { transportFetch: transportOrOptions }
      : (transportOrOptions ?? {});
  const transportFetch = options.transportFetch ?? fetch;
  const callerSignal = options.abortSignal;

  let observedRetryAfter: number | undefined;
  let deadlineExpired = false;
  let activeSdkSignal: AbortSignal | undefined;
  const onSdkAbort = () => {
    if (!callerSignal?.aborted) {
      deadlineExpired = true;
    }
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: GEMINI_TIMEOUT_MS,
      retryOptions: { attempts: 1 },
      // Official SDK HttpOptions.fetch hook lets us inspect per-request Retry-After
      // headers on 429 and distinguish SDK 20s deadline aborts from caller aborts
      // across both header wait and response body consumption.
      fetch: async (input, init) => {
        const sdkSignal = init?.signal ?? undefined;
        if (activeSdkSignal && activeSdkSignal !== sdkSignal) {
          activeSdkSignal.removeEventListener("abort", onSdkAbort);
        }
        activeSdkSignal = sdkSignal;
        if (sdkSignal) {
          if (sdkSignal.aborted) {
            onSdkAbort();
          } else {
            sdkSignal.addEventListener("abort", onSdkAbort, { once: true });
          }
        }
        try {
          const response = await transportFetch(input, init);
          if (response.status === 429) {
            observedRetryAfter = validateRetryAfter(response.headers.get("retry-after"));
          }
          return response;
        } catch (err) {
          if (!callerSignal?.aborted && sdkSignal?.aborted) {
            deadlineExpired = true;
          }
          throw err;
        }
      },
    },
  });
  let responseText: string;
  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
      contents,
      config: {
        ...(callerSignal ? { abortSignal: callerSignal } : {}),
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object",
          properties: Object.fromEntries(Object.entries(choices).map(([category, options]) =>
            [category, { type: "string", enum: options.map((option) => option.id) }])),
          required: ["routine", "indoor", "travel"],
          additionalProperties: false,
        },
        maxOutputTokens: 512,
      },
    });
    responseText = response.text ?? "";
  } catch (err) {
    if (!callerSignal?.aborted && activeSdkSignal?.aborted) {
      deadlineExpired = true;
    }
    throw classifyUpstreamGeminiError(err, {
      observedRetryAfterSeconds: observedRetryAfter,
      deadlineExpired,
    });
  } finally {
    activeSdkSignal?.removeEventListener("abort", onSdkAbort);
    activeSdkSignal = undefined;
  }
  return responseText;
}
