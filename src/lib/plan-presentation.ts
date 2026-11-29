import type { CatalogueActionId } from "./server/recommendations";
import type { Plan, Profile } from "./contracts";
import { ApiRequestError, type ApiRequestErrorKind } from "./http-client";

export const PLAN_BASIS_COPY: Record<Plan["basis"], string> = {
  "recent-station": "Based on recent readings from nearby monitoring stations (OpenAQ).",
  "recent-model":
    "Based on regional air quality estimates (Open-Meteo / CAMS), because recent station readings were unavailable.",
  limited:
    "Recent local air quality data was unavailable, so recommendations focus on general daily preparation.",
};

export const ACTION_BENEFIT_SUMMARY: Partial<Record<string, string>> = {
  modelBackup: "Keeps optional activity flexible while you verify local conditions.",
  bundleRoutine: "Can avoid a separate motorized trip.",
  deferErrand: "Can reduce outdoor exposure and avoid a separate trip.",
  indoorPlay: "Helps limit strenuous outdoor exertion when outdoor air quality is poor.",
  indoorBreak: "Helps reduce extra time spent outdoors near particle pollution.",
  checkBefore: "Helps you decide whether to shorten or move optional outdoor activity.",
  workBreak: "Helps keep outdoor breaks flexible when conditions worsen.",
  calmRoute: "Helps lower exposure to heavy roadside vehicle exhaust.",
  exhaust: "Helps vent cooking smoke outdoors before it spreads through the house.",
  smoke: "Helps prevent extra smoke particles from building up indoors.",
  filter: "Helps keep an existing air purifier working as intended.",
  playSpace: "Helps keep children's play away from cooking fumes and indoor smoke.",
  sittingRoom: "Helps keep shared living rooms used by older adults free of smoke.",
  combine: "Helps cut down separate motorised trips and fuel use.",
  shared: "Helps lower vehicle emissions compared with solo trips.",
  noIdle: "Helps avoid unnecessary tailpipe exhaust while parked and waiting.",
  maintain: "Helps continue lower-emission travel instead of adding solo car trips.",
  transitErrands: "Helps avoid separate vehicle trips by pairing errands with regular transit.",
  activeErrands: "Helps replace short motorised errands when outdoor conditions allow.",
} satisfies Record<CatalogueActionId, string>;

export function getRelevantCircumstances(
  category: "routine" | "indoor" | "travel",
  profile: Profile,
  plan: Plan
): string[] {
  const tags: string[] = [];

  if (category === "routine") {
    if (profile.members.length > 0) {
      tags.push(...profile.members);
    }
    if (profile.commute === "Walking or cycling") {
      tags.push("Walking or cycling");
    }
    tags.push(profile.priority);
    if (plan.basis === "limited") {
      tags.push("Limited recent data");
    }
  } else if (category === "indoor") {
    if (profile.members.includes("Children")) tags.push("Children at home");
    if (profile.members.includes("Older adults")) tags.push("Older adults at home");
    if (tags.length === 0 && profile.members.length > 0) {
      tags.push(...profile.members);
    }
    tags.push("Indoor air care");
  } else {
    tags.push(profile.commute);
    if (profile.priority === "Lower-emission travel" || profile.priority === "Flexible errands") {
      tags.push(profile.priority);
    }
  }

  return tags;
}

export interface ActionPlanErrorInfo {
  kind: ApiRequestErrorKind;
  title: string;
  message: string;
  guidance: string;
}

export function classifyActionPlanError(error: unknown): ActionPlanErrorInfo {
  const rawMessage = error instanceof Error ? error.message.trim() : "";
  const status = error instanceof ApiRequestError ? error.status : undefined;
  const retryAfter = error instanceof ApiRequestError ? error.retryAfter : null;

  let kind: ApiRequestErrorKind =
    error instanceof ApiRequestError ? error.kind : "server";

  if (!(error instanceof ApiRequestError)) {
    if (
      (error instanceof DOMException && error.name === "TimeoutError") ||
      (error instanceof Error && error.name === "TimeoutError") ||
      /timed?\s*out|timeout|deadline/i.test(rawMessage)
    ) {
      kind = "timeout";
    } else if (/rate\s*limit|too many requests|quota|exhausted/i.test(rawMessage)) {
      kind = "rate-limit";
    } else if (
      error instanceof TypeError ||
      /failed to fetch|networkerror|network request failed/i.test(rawMessage)
    ) {
      kind = "network";
    } else if (/not configured|unavailable/i.test(rawMessage)) {
      kind = "unavailable";
    }
  }

  switch (kind) {
    case "rate-limit": {
      const retrySeconds = retryAfter && /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter.trim()) : null;
      const waitAdvice =
        retrySeconds && retrySeconds > 0
          ? `Wait about ${retrySeconds} ${retrySeconds === 1 ? "second" : "seconds"} and try again.`
          : "Wait a short moment before trying again.";
      return {
        kind,
        title: "Too many requests right now",
        message:
          rawMessage ||
          "The recommendation service is temporarily rate-limiting requests.",
        guidance: `${waitAdvice} Your household selections and outdoor air-quality readings remain preserved.`,
      };
    }
    case "timeout":
      return {
        kind,
        title: "Action plan request timed out",
        message:
          rawMessage ||
          "Generating your action plan took longer than expected.",
        guidance:
          "This can happen when upstream air-quality or Gemini services take extra time to respond. Wait a moment and click Retry action plan.",
      };
    case "unavailable":
      return {
        kind,
        title: "Recommendation service unavailable",
        message:
          rawMessage ||
          "AI plans are temporarily unavailable right now.",
        guidance:
          "Outdoor monitoring readings and regional estimates above remain available while AI selection is offline.",
      };
    case "network":
      return {
        kind,
        title: "Connection interrupted",
        message: "Could not reach the recommendation service from your browser.",
        guidance: "Check your internet connection and click Retry action plan.",
      };
    case "server":
    default:
      return {
        kind: status === 429 ? "rate-limit" : "server",
        title: "Could not create your action plan",
        message: rawMessage || "An action plan could not be generated.",
        guidance:
          "Try clicking Retry action plan in a moment. The outdoor readings above remain available.",
      };
  }
}
