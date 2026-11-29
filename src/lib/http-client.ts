import type { ZodType } from "zod";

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

export async function requestJson<T>(schema: ZodType<T>, url: string, init?: RequestInit): Promise<T> {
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
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new ApiRequestError("The server returned an unreadable response. Try again.", {
      status: response.status,
      kind: "server",
    });
  }
  return parsed.data;
}
