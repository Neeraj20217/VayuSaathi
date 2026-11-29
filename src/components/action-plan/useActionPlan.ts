import { useEffect, useRef, useState } from "react";
import { planResponse } from "@/lib/api-responses";
import type { AirQuality, Plan, Profile } from "@/lib/contracts";
import { requestJson } from "@/lib/http-client";
import { classifyActionPlanError, type ActionPlanErrorInfo } from "@/lib/plan-presentation";

export function useActionPlan() {
  const [savedPlan, setSavedPlan] = useState<{ plan: Plan; air: AirQuality } | null>(null);
  const [error, setError] = useState<{ message: string; detail?: ActionPlanErrorInfo } | null>(null);
  const [generating, setGenerating] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);

  function reset() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setGenerating(false);
    setSavedPlan(null);
    setError(null);
  }

  async function generate(expectedCityId: number, profile: Profile, onReadings: (air: AirQuality) => void) {
    if (activeRequest.current) return;
    if (!profile.members.length) {
      setError({ message: "Please select at least one household member." });
      return;
    }
    const request = new AbortController();
    activeRequest.current = request;
    setGenerating(true);
    setSavedPlan(null);
    setError(null);

    try {
      const result = await requestJson(planResponse(expectedCityId), "/api/recommendations", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cityId: expectedCityId, profile }),
      });
      if (activeRequest.current !== request || request.signal.aborted) return;
      setSavedPlan(result);
      onReadings(result.air);
    } catch (err) {
      if (activeRequest.current !== request || request.signal.aborted) return;
      const detail = classifyActionPlanError(err);
      setError({ message: detail.message, detail });
    } finally {
      if (activeRequest.current === request && !request.signal.aborted) {
        activeRequest.current = null;
        setGenerating(false);
      }
    }
  }

  return { savedPlan, error, generating, generate, reset };
}
