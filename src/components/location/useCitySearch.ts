import { useCallback, useEffect, useRef, useState } from "react";
import { citySearchResponse } from "@/lib/api-responses";
import type { City } from "@/lib/contracts";
import { findNearestSupportedMetro, type LocationOrigin } from "@/lib/geography";
import { requestJson } from "@/lib/http-client";
import { findIndianStateMatch } from "@/lib/india-states";

const AUTOCOMPLETE_DEBOUNCE_MS = 300;
const CITY_CACHE_TTL_MS = 300_000;
const CITY_CACHE_MAX_ENTRIES = 50;

function normalizeCityCacheKey(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, " ");
}

export function useCitySearch(onCitySelected: (changed: boolean) => void) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<City[] | null>(null);
  const [city, setCity] = useState<City | null>(null);
  const [locationOrigin, setLocationOrigin] = useState<LocationOrigin>("default");
  const [searchingMode, setSearchingMode] = useState<"idle" | "autocomplete" | "submit">("idle");
  const [locating, setLocating] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [locationNotice, setLocationNotice] = useState("");

  const userChoseSearch = useRef(false);
  const autocompleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSequence = useRef(0);
  const citySearchCache = useRef(new Map<string, { cities: City[]; cachedAt: number }>());
  const inFlightCityLookup = useRef<{
    key: string;
    controller: AbortController;
    promise: Promise<City[]>;
  } | null>(null);

  const cancelPendingSearch = useCallback((preserveInFlightKey?: string) => {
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
    inFlightCityLookup.current?.controller.abort();
    inFlightCityLookup.current = null;
  }, []);

  useEffect(() => () => cancelPendingSearch(), [cancelPendingSearch]);

  useEffect(() => {
    const controller = new AbortController();
    requestJson(citySearchResponse, "/api/cities?q=Delhi", { signal: controller.signal })
      .then(({ cities }) => {
        if (!controller.signal.aborted && !userChoseSearch.current && cities[0]) {
          setCity(cities[0]);
          setLocationOrigin("default");
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  function chooseCity(next: City, origin: LocationOrigin = "selected") {
    userChoseSearch.current = true;
    cancelPendingSearch();
    searchSequence.current += 1;
    setSearchingMode("idle");
    setLocationOrigin(origin);
    setMatches(null);
    const changed = next.id !== city?.id;
    onCitySelected(changed);
    if (changed) setCity(next);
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
    const promise = requestJson(citySearchResponse,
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
    setSearchingMode("idle");

    if (term.length < 3) return;

    autocompleteTimer.current = setTimeout(async () => {
      autocompleteTimer.current = null;
      const cached = getCachedCities(term);
      if (cached !== null) {
        if (seq !== searchSequence.current) return;
        setSearchError("");
        setMatches(cached);
        setSearchingMode("idle");
        return;
      }

      const { controller, promise } = getOrStartCityLookup(term);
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
    function acceptResults(cities: City[]) {
      if (cities.length === 1 && !stateMatch) {
        chooseCity(cities[0], originOnSingleMatch);
      } else {
        setMatches(cities);
      }
    }

    const cachedCities = getCachedCities(term);
    if (cachedCities !== null) {
      setSearchingMode("idle");
      acceptResults(cachedCities);
      return;
    }

    const { controller, promise } = getOrStartCityLookup(term);
    setSearchingMode("submit");
    setMatches(null);

    try {
      const cities = await promise;
      if (seq !== searchSequence.current || controller.signal.aborted) return;
      acceptResults(cities);
    } catch (err) {
      if (seq !== searchSequence.current || controller.signal.aborted) return;
      setSearchError(err instanceof Error ? err.message : "City search failed. Try again.");
    } finally {
      if (seq === searchSequence.current) {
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
    cancelPendingSearch();
    searchSequence.current += 1;
    setSearchingMode("idle");
    setMatches(null);
    setSearchError("");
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
    setSearchingMode("idle");
    setQuery("");
    setMatches(null);
    setSearchError("");
    setLocationNotice("");
  }

  return {
    city, locationOrigin, query, matches, locating, searchError, locationNotice,
    searching: searchingMode !== "idle",
    submitting: searchingMode === "submit",
    changeQuery: handleQueryChange, search: runCitySearch, chooseCity,
    useCurrentLocation: handleUseLocation, clearSearch, dismissMatches: () => setMatches(null),
  };
}
