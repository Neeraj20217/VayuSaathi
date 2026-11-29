"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ActionPlanPanel } from "@/components/action-plan/ActionPlanPanel";
import { AirQualityDashboard } from "@/components/air-quality/AirQualityDashboard";
import { AtmosphericBackground } from "@/components/atmosphere/AtmosphericBackground";
import { CloudLayers } from "@/components/atmosphere/CloudLayers";
import { AboutDataSection } from "@/components/guidance/AboutDataSection";
import { HealthSafetySection } from "@/components/guidance/HealthSafetySection";
import { HouseholdProfileForm } from "@/components/household/HouseholdProfileForm";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { LocationSelector } from "@/components/location/LocationSelector";
import { useTheme } from "@/components/theme/ThemeProvider";
import { computeAtmosphereState } from "@/lib/atmosphere";
import {
  classifyActionPlanError,
  findNearestSupportedMetro,
  requestJson,
  type ActionPlanErrorInfo,
  type AppViewTab,
  type LocationOrigin,
} from "@/lib/air-quality-utils";
import { members, type AirQuality, type City, type Plan, type Profile } from "@/lib/contracts";
import { findIndianStateMatch } from "@/lib/india-states";

const INITIAL_PROFILE: Profile = {
  members: [],
  commute: "No regular commute",
  priority: "Flexible errands",
};

const AUTOCOMPLETE_DEBOUNCE_MS = 300;
const CITY_CACHE_TTL_MS = 300_000;
const CITY_CACHE_MAX_ENTRIES = 50;
const FRESHNESS_REFRESH_INTERVAL_MS = 60_000;

function normalizeCityCacheKey(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, " ");
}

function getProfileSignature(profile: Profile): string {
  return `${[...profile.members].sort().join(",")}|${profile.commute}|${profile.priority}`;
}

export function VayuSaathiApp() {
  const [activeTab, setActiveTab] = useState<AppViewTab>("assistant");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<City[] | null>(null);
  const [city, setCity] = useState<City | null>(null);
  const [locationOrigin, setLocationOrigin] = useState<LocationOrigin>("default");
  const [searching, setSearching] = useState(false);
  const [searchingMode, setSearchingMode] = useState<"idle" | "autocomplete" | "submit">("idle");
  const [locating, setLocating] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [locationNotice, setLocationNotice] = useState("");

  const [air, setAir] = useState<AirQuality | null>(null);
  const [airCheckedAt, setAirCheckedAt] = useState<number | undefined>(undefined);
  const [airError, setAirError] = useState("");
  const [airAttempt, setAirAttempt] = useState(0);

  const [profile, setProfile] = useState<Profile>(INITIAL_PROFILE);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planAirSnapshot, setPlanAirSnapshot] = useState<AirQuality | null>(null);
  const [planEvaluatedAt, setPlanEvaluatedAt] = useState<number | undefined>(undefined);
  const [planError, setPlanError] = useState("");
  const [planErrorInfo, setPlanErrorInfo] = useState<ActionPlanErrorInfo | null>(null);
  const [generating, setGenerating] = useState(false);

  const { resolvedTheme } = useTheme();
  const planRequest = useRef<AbortController | null>(null);
  const planRequestInFlight = useRef(false);
  const latestCityIdRef = useRef<number | undefined>(city?.id);
  const latestProfileSignatureRef = useRef<string>(getProfileSignature(profile));
  useEffect(() => {
    latestCityIdRef.current = city?.id;
    latestProfileSignatureRef.current = getProfileSignature(profile);
  }, [city?.id, profile]);
  const autocompleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const searchSequence = useRef(0);
  const citySearchCache = useRef(new Map<string, { cities: City[]; cachedAt: number }>());
  const inFlightCityLookup = useRef<{
    key: string;
    controller: AbortController;
    promise: Promise<City[]>;
  } | null>(null);

  function cancelPendingSearch(preserveInFlightKey?: string) {
    if (autocompleteTimer.current) {
      clearTimeout(autocompleteTimer.current);
      autocompleteTimer.current = null;
    }
    if (
      preserveInFlightKey &&
      inFlightCityLookup.current &&
      inFlightCityLookup.current.key === preserveInFlightKey &&
      !inFlightCityLookup.current.controller.signal.aborted
    ) {
      return;
    }
    searchAbort.current?.abort();
    searchAbort.current = null;
    inFlightCityLookup.current = null;
  }

  useEffect(() => () => {
    planRequest.current?.abort();
    cancelPendingSearch();
  }, []);

  function invalidatePlanRequest() {
    planRequest.current?.abort();
    planRequest.current = null;
    planRequestInFlight.current = false;
    setGenerating(false);
  }

  const userChoseSearch = useRef(false);
  const cityId = city?.id;
  const loadingAir = Boolean(city && !air && !airError);
  const atmosphere = useMemo(
    () => computeAtmosphereState({ city, air, loading: loadingAir, theme: resolvedTheme }),
    [city, air, loadingAir, resolvedTheme]
  );

  useEffect(() => {
    const controller = new AbortController();
    requestJson<{ cities: City[] }>("/api/cities?q=Delhi", { signal: controller.signal })
      .then(({ cities }) => {
        if (!controller.signal.aborted && !userChoseSearch.current && cities[0]) {
          setCity(cities[0]);
          setLocationOrigin("default");
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!cityId) return;
    const controller = new AbortController();
    requestJson<AirQuality>("/api/air-quality?cityId=" + cityId, { signal: controller.signal })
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
    return () => controller.abort();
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

  function clearPlanState() {
    setPlan(null);
    setPlanAirSnapshot(null);
    setPlanEvaluatedAt(undefined);
    setPlanError("");
    setPlanErrorInfo(null);
  }

  function chooseCity(next: City, origin: LocationOrigin = "selected") {
    cancelPendingSearch();
    searchSequence.current += 1;
    setSearching(false);
    setSearchingMode("idle");
    setLocationOrigin(origin);
    setMatches(null);
    setActiveTab("assistant");
    if (next.id === cityId) return;

    invalidatePlanRequest();
    setCity(next);
    setAir(null);
    setAirError("");
    clearPlanState();
  }

  function getCachedCities(term: string): City[] | null {
    const cacheKey = normalizeCityCacheKey(term);
    const cached = citySearchCache.current.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < CITY_CACHE_TTL_MS) {
      return cached.cities;
    }
    return null;
  }

  function storeCityCache(cacheKey: string, cities: City[]) {
    if (citySearchCache.current.size >= CITY_CACHE_MAX_ENTRIES) {
      const oldestKey = citySearchCache.current.keys().next().value;
      if (oldestKey !== undefined) citySearchCache.current.delete(oldestKey);
    }
    citySearchCache.current.set(cacheKey, { cities, cachedAt: Date.now() });
  }

  function getOrStartCityLookup(term: string): {
    controller: AbortController;
    promise: Promise<City[]>;
  } {
    const cacheKey = normalizeCityCacheKey(term);
    const existing = inFlightCityLookup.current;
    if (existing && existing.key === cacheKey && !existing.controller.signal.aborted) {
      return { controller: existing.controller, promise: existing.promise };
    }

    const controller = new AbortController();
    searchAbort.current = controller;
    const promise = requestJson<{ cities: City[] }>(
      "/api/cities?q=" + encodeURIComponent(term),
      { signal: controller.signal }
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          storeCityCache(cacheKey, result.cities);
        }
        return result.cities;
      })
      .finally(() => {
        if (inFlightCityLookup.current?.controller === controller) {
          inFlightCityLookup.current = null;
        }
        if (searchAbort.current === controller) {
          searchAbort.current = null;
        }
      });

    inFlightCityLookup.current = { key: cacheKey, controller, promise };
    return { controller, promise };
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    setSearchError("");
    setLocationNotice("");
    setMatches(null);

    const term = value.trim();
    cancelPendingSearch();
    const seq = ++searchSequence.current;
    setSearching(false);
    setSearchingMode("idle");

    if (term.length < 3) return;

    autocompleteTimer.current = setTimeout(async () => {
      autocompleteTimer.current = null;
      const cached = getCachedCities(term);
      if (cached !== null) {
        if (seq !== searchSequence.current) return;
        setSearchError("");
        setMatches(cached);
        setSearching(false);
        setSearchingMode("idle");
        return;
      }

      const { controller, promise } = getOrStartCityLookup(term);
      setSearching(true);
      setSearchingMode("autocomplete");

      try {
        const cities = await promise;
        if (seq !== searchSequence.current || controller.signal.aborted) return;
        setMatches(cities);
      } catch (err) {
        if (seq !== searchSequence.current || controller.signal.aborted) return;
        setMatches(null);
        setSearchError(err instanceof Error ? err.message : "City search failed. Try again.");
      } finally {
        if (seq === searchSequence.current) {
          setSearching(false);
          setSearchingMode("idle");
        }
      }
    }, AUTOCOMPLETE_DEBOUNCE_MS);
  }

  async function runCitySearch(
    searchQuery: string,
    notice?: string,
    originOnSingleMatch: LocationOrigin = "selected"
  ) {
    const term = searchQuery.trim();
    if (term.length < 2) return;
    const cacheKey = normalizeCityCacheKey(term);
    cancelPendingSearch(cacheKey);
    const seq = ++searchSequence.current;
    userChoseSearch.current = true;
    setQuery(term);
    setSearchError("");
    setLocationNotice(notice ?? "");

    const stateMatch = findIndianStateMatch(term);
    const cachedCities = getCachedCities(term);
    if (cachedCities !== null) {
      setSearching(false);
      setSearchingMode("idle");
      if (!cachedCities.length) {
        setMatches([]);
      } else if (cachedCities.length === 1 && !stateMatch) {
        chooseCity(cachedCities[0], originOnSingleMatch);
      } else {
        setMatches(cachedCities);
      }
      return;
    }

    const { controller, promise } = getOrStartCityLookup(term);
    setSearching(true);
    setSearchingMode("submit");
    setMatches(null);

    try {
      const cities = await promise;
      if (seq !== searchSequence.current || controller.signal.aborted) return;
      if (!cities.length) {
        setMatches([]);
        return;
      }
      if (cities.length === 1 && !stateMatch) {
        chooseCity(cities[0], originOnSingleMatch);
      } else {
        setMatches(cities);
      }
    } catch (err) {
      if (seq !== searchSequence.current || controller.signal.aborted) return;
      setSearchError(err instanceof Error ? err.message : "City search failed. Try again.");
    } finally {
      if (seq === searchSequence.current) {
        setSearching(false);
        setSearchingMode("idle");
      }
    }
  }

  function handleUseLocation() {
    if (!navigator.geolocation) {
      setLocationNotice("Location access is unavailable in this browser. Search by city name instead.");
      return;
    }
    userChoseSearch.current = true;
    setLocating(true);
    setLocationNotice("");

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setLocating(false);
        const { metro, withinRange } = findNearestSupportedMetro(
          position.coords.latitude,
          position.coords.longitude
        );
        if (!withinRange) {
          setLocationNotice(
            "Your location is more than 50 km from our five quick-locate metros. Please search for your city or town above."
          );
          return;
        }
        await runCitySearch(
          metro.name,
          `Nearest supported city: ${metro.name}. Showing readings for ${metro.name}.`,
          "detected"
        );
      },
      () => {
        setLocating(false);
        setLocationNotice("Could not access your browser location. Please search by city name.");
      },
      { timeout: 7000 }
    );
  }

  function clearSearch() {
    cancelPendingSearch();
    searchSequence.current += 1;
    userChoseSearch.current = true;
    setSearching(false);
    setSearchingMode("idle");
    setQuery("");
    setMatches(null);
    setSearchError("");
    setLocationNotice("");
  }

  function refreshAirReadings() {
    if (!city) return;
    invalidatePlanRequest();
    setAir(null);
    setAirError("");
    clearPlanState();
    setAirAttempt((v) => v + 1);
  }

  function toggleMember(member: (typeof members)[number]) {
    invalidatePlanRequest();
    setProfile((prev) => {
      const exists = prev.members.includes(member);
      const updated = exists ? prev.members.filter((m) => m !== member) : [...prev.members, member];
      return { ...prev, members: updated };
    });
    clearPlanState();
  }

  function updateCommute(commute: Profile["commute"]) {
    invalidatePlanRequest();
    setProfile((prev) => ({ ...prev, commute }));
    clearPlanState();
  }

  function updatePriority(priority: Profile["priority"]) {
    invalidatePlanRequest();
    setProfile((prev) => ({ ...prev, priority }));
    clearPlanState();
  }

  async function requestActionPlan() {
    if (!city || loadingAir || generating || planRequestInFlight.current) return;
    if (!profile.members.length) {
      setPlanError("Please select at least one household member.");
      setPlanErrorInfo(null);
      return;
    }
    if (planRequest.current) return;
    const expectedCityId = city.id;
    const expectedProfileSignature = getProfileSignature(profile);
    const request = new AbortController();
    planRequest.current = request;
    planRequestInFlight.current = true;
    setGenerating(true);
    clearPlanState();

    try {
      const result = await requestJson<{ air: AirQuality; plan: Plan }>("/api/recommendations", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cityId: expectedCityId, profile }),
      });
      if (
        planRequest.current !== request ||
        request.signal.aborted ||
        latestCityIdRef.current !== expectedCityId ||
        latestProfileSignatureRef.current !== expectedProfileSignature
      ) {
        return;
      }
      if (result.air.city.id !== expectedCityId) {
        throw new Error("The plan response did not match the selected city.");
      }
      setAir(result.air);
      setAirCheckedAt(Date.now());
      setAirError("");
      setPlanAirSnapshot(result.air);
      setPlanEvaluatedAt(result.plan.evaluatedAt);
      setPlan(result.plan);
    } catch (err) {
      if (
        planRequest.current === request &&
        !request.signal.aborted &&
        latestCityIdRef.current === expectedCityId &&
        latestProfileSignatureRef.current === expectedProfileSignature
      ) {
        const errorInfo = classifyActionPlanError(err);
        setPlanError(errorInfo.message);
        setPlanErrorInfo(errorInfo);
      }
    } finally {
      if (planRequest.current === request && !request.signal.aborted) {
        planRequest.current = null;
        planRequestInFlight.current = false;
        setGenerating(false);
      }
    }
  }

  function handlePlanSubmit(event: FormEvent) {
    event.preventDefault();
    void requestActionPlan();
  }

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as AppViewTab)}
      className="relative flex min-h-screen flex-col gap-0"
    >
      {/* Single fixed viewport-sized atmospheric background (static sky and drifting cloud layers) */}
      <div
        className="pointer-events-none fixed inset-0 z-0 bg-background transition-colors duration-700 ease-out motion-reduce:transition-none"
        style={{
          background: atmosphere.cloudsActive
            ? `linear-gradient(180deg, ${atmosphere.skyTop} 0%, ${atmosphere.skyBottom} 58%, ${atmosphere.pageWash} 100%)`
            : undefined,
        }}
        aria-hidden="true"
      >
        {atmosphere.cloudsActive && (
          <CloudLayers
            speed={atmosphere.cloudSpeed}
            count={atmosphere.cloudCount}
            color={atmosphere.cloudColor}
          />
        )}
      </div>

      <div className="relative z-10 flex min-h-screen flex-col">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>

        <SiteHeader activeTab={activeTab} />

        <main id="main" tabIndex={-1} className="flex-1 bg-transparent outline-none">
          <AtmosphericBackground city={city} atmosphere={atmosphere}>
            <LocationSelector
              query={query}
              onQueryChange={handleQueryChange}
              matches={matches}
              onDismissMatches={() => setMatches(null)}
              city={city}
              searching={searching}
              submitting={searching && searchingMode === "submit"}
              locating={locating}
              searchError={searchError}
              locationNotice={locationNotice}
              onSearch={(term) => void runCitySearch(term)}
              onChooseCity={(selected, origin) => chooseCity(selected, origin ?? "selected")}
              onUseLocation={handleUseLocation}
              onClearSearch={clearSearch}
            />
          </AtmosphericBackground>

          <div className="mx-auto w-full max-w-[1380px] px-4 pt-6 sm:px-6">
            <TabsContent value="assistant" className="mt-0 space-y-6">
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.16fr)_minmax(0,0.84fr)]">
                <AirQualityDashboard
                  city={city}
                  locationOrigin={locationOrigin}
                  air={air}
                  airCheckedAt={airCheckedAt}
                  airError={airError}
                  loadingAir={loadingAir}
                  generatingPlan={generating}
                  onRefresh={refreshAirReadings}
                />

                <HouseholdProfileForm
                  profile={profile}
                  validationError={planError}
                  disabled={generating}
                  generating={generating}
                  canGenerate={Boolean(city && !loadingAir && profile.members.length > 0)}
                  onToggleMember={toggleMember}
                  onCommuteChange={updateCommute}
                  onPriorityChange={updatePriority}
                  onSubmit={handlePlanSubmit}
                />
              </div>

              <div className="sr-only" role="status" aria-live="polite">
                {generating
                  ? "Generating your personalized household action plan."
                  : plan
                    ? "Your personalized household action plan is ready below."
                    : ""}
              </div>

              <ActionPlanPanel
                city={city}
                air={planAirSnapshot ?? air}
                evaluatedAt={planEvaluatedAt}
                profile={profile}
                plan={plan}
                generating={generating}
                planError={profile.members.length > 0 ? planError : ""}
                planErrorInfo={profile.members.length > 0 ? planErrorInfo : null}
                canRetry={Boolean(city && !loadingAir && profile.members.length > 0)}
                onRetry={() => void requestActionPlan()}
              />
            </TabsContent>

            <TabsContent value="about-data" className="mt-0">
              <AboutDataSection />
            </TabsContent>

            <TabsContent value="health-guide" className="mt-0">
              <HealthSafetySection />
            </TabsContent>
          </div>
        </main>

        <SiteFooter />
      </div>
    </Tabs>
  );
}
