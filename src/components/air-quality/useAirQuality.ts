import { useEffect, useRef, useState } from "react";
import { airQualityResponse } from "@/lib/api-responses";
import type { AirQuality } from "@/lib/contracts";
import { requestJson } from "@/lib/http-client";

const FRESHNESS_REFRESH_INTERVAL_MS = 60_000;

export function useAirQuality(cityId: number | undefined) {
  const [receivedAir, setAir] = useState<AirQuality | null>(null);
  const [airCheckedAt, setAirCheckedAt] = useState<number | undefined>(undefined);
  const [airError, setAirError] = useState("");
  const [airAttempt, setAirAttempt] = useState(0);
  const activeRequest = useRef<AbortController | null>(null);

  const air = receivedAir && receivedAir.city.id === cityId ? receivedAir : null;
  const loadingAir = Boolean(cityId && !air && !airError);

  useEffect(() => {
    if (!cityId) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    requestJson(airQualityResponse(cityId), "/api/air-quality?cityId=" + cityId, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setAir(result);
          setAirCheckedAt(Date.now());
        }
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) {
          setAirError(err.message || "Failed to retrieve air quality data.");
        }
      });
    return () => {
      controller.abort();
      if (activeRequest.current === controller) activeRequest.current = null;
    };
  }, [cityId, airAttempt]);

  const hasAirReadings = Boolean(air);
  useEffect(() => {
    if (!hasAirReadings) return;
    const updateFreshnessClock = () => setAirCheckedAt(Date.now());
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        updateFreshnessClock();
      }
    };

    const intervalId = setInterval(updateFreshnessClock, FRESHNESS_REFRESH_INTERVAL_MS);
    window.addEventListener("focus", updateFreshnessClock);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", updateFreshnessClock);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasAirReadings]);

  function clear() {
    activeRequest.current?.abort();
    setAir(null);
    setAirError("");
  }

  function refresh() {
    clear();
    setAirAttempt((attempt) => attempt + 1);
  }

  function acceptPlanReadings(readings: AirQuality) {
    activeRequest.current?.abort();
    setAir(readings);
    setAirCheckedAt(Date.now());
    setAirError("");
  }

  return { air, airCheckedAt, airError, loadingAir, clear, refresh, acceptPlanReadings };
}
