"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Loader2,
  LocateFixed,
  X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ExpandingSearchDock } from "@/components/ui/expanding-search-dock-shadcnui";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { POPULAR_METROS, type LocationOrigin } from "@/lib/geography";
import type { City } from "@/lib/contracts";
import { findIndianStateMatch } from "@/lib/india-states";
import { cn } from "@/lib/utils";

interface LocationSelectorProps {
  query: string;
  onQueryChange: (value: string) => void;
  matches: City[] | null;
  onDismissMatches: () => void;
  city: City | null;
  searching: boolean;
  submitting?: boolean;
  locating: boolean;
  searchError: string;
  locationNotice: string;
  onSearch: (term: string) => void;
  onChooseCity: (city: City, origin?: LocationOrigin) => void;
  onUseLocation: () => void;
  onClearSearch: () => void;
}

function getCityOptionValue(item: City) {
  const meta = [item.locality, item.region, "India"].filter(Boolean).join(" · ");
  return `${item.id}-${item.name}-${meta}`;
}

export function LocationSelector({
  query,
  onQueryChange,
  matches,
  onDismissMatches,
  city,
  searching,
  submitting = false,
  locating,
  searchError,
  locationNotice,
  onSearch,
  onChooseCity,
  onUseLocation,
  onClearSearch,
}: LocationSelectorProps) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dockTriggerRef = useRef<HTMLButtonElement>(null);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [resultsListId, setResultsListId] = useState<string>();
  const attachList = useCallback((node: HTMLDivElement | null) => {
    resultsRef.current = node;
    setResultsListId(node?.id);
  }, []);
  const [dismissedMatches, setDismissedMatches] = useState<City[] | null>(null);
  const [popoverDismissed, setPopoverDismissed] = useState(true);
  const [openReason, setOpenReason] = useState<"autocomplete" | "submit">("autocomplete");
  const [selection, setSelection] = useState<{
    forMatches: City[] | null;
    index: number;
    domId?: string;
  }>({
    forMatches: null,
    index: -1,
  });

  const stateMatch = useMemo(() => findIndianStateMatch(query), [query]);
  const hasOptions = Boolean(matches && matches.length > 0);
  const hasPopoverContent =
    matches !== null ||
    (openReason === "autocomplete" && searching) ||
    (searchExpanded && Boolean(searchError));
  const popoverOpen =
    matches !== null
      ? dismissedMatches !== matches
      : !popoverDismissed &&
        ((openReason === "autocomplete" && searching) || (searchExpanded && Boolean(searchError)));
  const showResultsPopover = popoverOpen && hasPopoverContent;
  const expandedListId = showResultsPopover && hasOptions ? resultsListId : undefined;
  const interactionLocked = locating || submitting;

  const activeIndex = useMemo(() => {
    if (!matches || matches.length === 0) return -1;
    if (selection.forMatches === matches) {
      return selection.index >= 0 && selection.index < matches.length ? selection.index : -1;
    }
    return openReason === "submit" ? 0 : -1;
  }, [matches, selection, openReason]);

  const activeOption =
    activeIndex >= 0 && matches && matches[activeIndex] ? matches[activeIndex] : null;
  const activeCommandValue = activeOption ? getCityOptionValue(activeOption) : "__none__";
  const activeDescendantId =
    showResultsPopover && activeOption && selection.forMatches === matches
      ? selection.domId
      : undefined;

  function selectMatchIndex(nextMatches: City[], nextIndex: number) {
    const target = nextIndex >= 0 ? nextMatches[nextIndex] : undefined;
    const domId = target
      ? resultsRef.current?.querySelector(`[data-city-id="${target.id}"]`)?.id || undefined
      : undefined;
    setSelection({ forMatches: nextMatches, index: nextIndex, domId });
  }

  useEffect(() => {
    if (openReason === "submit" && showResultsPopover && matches && matches.length > 0) {
      resultsRef.current?.focus();
    }
  }, [openReason, showResultsPopover, matches]);

  useEffect(() => {
    if (!showResultsPopover || !activeOption) return;
    resultsRef.current
      ?.querySelector(`[data-city-id="${activeOption.id}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [showResultsPopover, activeOption]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!searchExpanded || interactionLocked || query.trim().length < 2) return;
    setOpenReason("submit");
    setDismissedMatches(null);
    setPopoverDismissed(false);
    setSelection({ forMatches: null, index: -1 });
    onSearch(query);
  }

  function restoreSearchFocus() {
    (searchExpanded ? inputRef.current : dockTriggerRef.current)?.focus();
  }

  function handleSelectMatch(selected: City) {
    onChooseCity(selected, "selected");
    setDismissedMatches(null);
    setPopoverDismissed(true);
    setSelection({ forMatches: null, index: -1 });
    restoreSearchFocus();
  }

  function closePopoverFromInput() {
    setDismissedMatches(matches);
    setPopoverDismissed(true);
    setSelection({ forMatches: null, index: -1 });
    onDismissMatches();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && showResultsPopover) {
      event.preventDefault();
      event.stopPropagation();
      closePopoverFromInput();
      return;
    }
    if (!showResultsPopover || !matches || matches.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % matches.length;
      selectMatchIndex(matches, nextIndex);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const nextIndex =
        activeIndex <= 0 ? matches.length - 1 : activeIndex - 1;
      selectMatchIndex(matches, nextIndex);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectMatchIndex(matches, 0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectMatchIndex(matches, matches.length - 1);
    } else if (event.key === "Enter" && activeOption) {
      event.preventDefault();
      handleSelectMatch(activeOption);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
          <Popover
            open={showResultsPopover}
            onOpenChange={(open) => {
              if (!open) {
                setDismissedMatches(matches);
                setPopoverDismissed(true);
                setSelection({ forMatches: null, index: -1 });
                onDismissMatches();
              } else {
                setDismissedMatches(null);
                setPopoverDismissed(false);
              }
            }}
          >
            <PopoverAnchor asChild>
              <div ref={anchorRef} className="city-search-slot relative min-w-0" data-expanded={searchExpanded}>
                <ExpandingSearchDock
                  expanded={searchExpanded}
                  onExpandedChange={(expanded) => {
                    setSearchExpanded(expanded);
                    if (!expanded) {
                      closePopoverFromInput();
                    }
                  }}
                  inputRef={inputRef}
                  triggerRef={dockTriggerRef}
                  disabled={interactionLocked}
                  resultsOpen={showResultsPopover}
                  canSubmit={query.trim().length >= 2 && !interactionLocked}
                  searching={searching}
                >
                  <label htmlFor="city-query" className="sr-only">
                    Search Indian city or town
                  </label>
                  <Input
                    id="city-query"
                    ref={inputRef}
                    type="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={query}
                    placeholder="Search Indian city or town (e.g. Delhi, Mumbai, Chanderi)"
                    required={searchExpanded}
                    disabled={!searchExpanded}
                    minLength={2}
                    maxLength={80}
                    readOnly={interactionLocked}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={Boolean(expandedListId)}
                    aria-controls={expandedListId}
                    aria-activedescendant={expandedListId ? activeDescendantId : undefined}
                    aria-describedby={searchError ? "city-search-error" : undefined}
                    className="city-search-field h-full rounded-full pr-16 pl-9 text-sm sm:text-base"
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      onQueryChange(nextValue);
                      setSelection({ forMatches: null, index: -1 });
                      setDismissedMatches(null);
                      if (nextValue.trim().length >= 3) {
                        setOpenReason("autocomplete");
                        setPopoverDismissed(false);
                      } else {
                        setPopoverDismissed(true);
                      }
                    }}
                    onKeyDown={handleInputKeyDown}
                  />
                  {query && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-8 top-1/2 size-7 -translate-y-1/2 rounded-full text-muted-foreground hover:text-foreground"
                      disabled={interactionLocked}
                      onClick={() => {
                        onClearSearch();
                        setDismissedMatches(null);
                        setPopoverDismissed(true);
                        setSelection({ forMatches: null, index: -1 });
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear city search query"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </ExpandingSearchDock>
              </div>
            </PopoverAnchor>

            <PopoverContent
              role="presentation"
              align="start"
              side="bottom"
              sideOffset={6}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                if (openReason === "submit") {
                  resultsRef.current?.focus();
                }
              }}
              onInteractOutside={(event) => {
                if (anchorRef.current?.contains(event.target as Node)) {
                  event.preventDefault();
                }
              }}
              onEscapeKeyDown={(event) => {
                if (!showResultsPopover) return;
                event.preventDefault();
                event.stopPropagation();
                closePopoverFromInput();
                restoreSearchFocus();
              }}
              className="w-[var(--radix-popover-trigger-width)] min-w-[280px] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-xl p-0"
            >
              {searching && matches === null ? (
                <div
                  className="flex items-center gap-2.5 px-4 py-4 text-sm text-muted-foreground"
                  role="status"
                >
                  <Loader2
                    className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span>Searching Indian cities and towns…</span>
                </div>
              ) : searchError && matches === null ? (
                <div
                  className="flex items-start gap-2.5 px-4 py-3.5 text-sm text-destructive"
                  role="alert"
                  id={showResultsPopover ? "city-search-error" : undefined}
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{searchError}</span>
                </div>
              ) : matches && matches.length === 0 ? (
                stateMatch ? (
                  <div className="px-4 py-4 text-sm" role="status">
                    <p className="font-medium text-foreground">
                      {stateMatch.name} is an Indian state or union territory
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Air quality is reported for individual cities and towns. Try searching{" "}
                      {stateMatch.examples.join(", ")} or another town in {stateMatch.name}.
                    </p>
                  </div>
                ) : (
                  <div className="px-4 py-5 text-sm text-muted-foreground" role="status">
                    No matching Indian cities or towns found. Check the spelling or try a nearby town.
                  </div>
                )
              ) : (
                <>
                  {stateMatch && (
                    <div
                      className="border-b border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
                      role="note"
                    >
                      <p className="font-medium text-foreground">
                        {stateMatch.name} is an Indian state or union territory
                      </p>
                      <p className="mt-0.5">
                        Air quality is reported for individual cities and towns. Try searching{" "}
                        {stateMatch.examples.join(", ")} or another town in {stateMatch.name}.
                        Matching places are listed below.
                      </p>
                    </div>
                  )}
                  <Command
                    shouldFilter={false}
                    loop
                    value={activeCommandValue}
                    onValueChange={(value) => {
                      if (!matches) return;
                      const idx = matches.findIndex((item) => getCityOptionValue(item) === value);
                      selectMatchIndex(matches, idx);
                    }}
                  >
                    <CommandList
                      ref={attachList}
                      label="Matching cities"
                      className="max-h-[min(18rem,45vh)]"
                    >
                      <CommandGroup
                        heading={`Matching Indian places (${matches?.length ?? 0})`}
                      >
                        {(matches ?? []).map((item) => {
                          const isSelected = item.id === city?.id;
                          const meta = [item.locality, item.region, "India"]
                            .filter(Boolean)
                            .join(" · ");
                          return (
                            <CommandItem
                              key={item.id}
                              data-city-id={item.id}
                              value={getCityOptionValue(item)}
                              onSelect={() => handleSelectMatch(item)}
                              className={cn(
                                "flex min-h-11 items-center justify-between gap-3 px-3 py-2",
                                isSelected && "bg-station-surface text-station"
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium text-foreground">
                                  {item.name}
                                </div>
                                <div className="truncate text-xs text-muted-foreground">{meta}</div>
                              </div>
                              {isSelected ? (
                                <Badge
                                  variant="outline"
                                  className="border-station-border bg-card text-station"
                                >
                                  <Check className="size-3" aria-hidden="true" />
                                  Selected
                                </Badge>
                              ) : (
                                <ArrowRight
                                  className="size-4 shrink-0 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              )}
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </>
              )}
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant="outline"
            className="glass-control min-h-11 shrink-0 border-input px-3.5 font-medium text-foreground"
            onClick={() => {
              setOpenReason("submit");
              setDismissedMatches(null);
              setPopoverDismissed(true);
              onUseLocation();
            }}
            disabled={interactionLocked}
          >
            {locating ? (
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <LocateFixed className="size-4 text-primary" aria-hidden="true" />
            )}
            <span>{locating ? "Locating…" : "Use my location"}</span>
          </Button>
        </form>

        {/* Popular metros quick-select */}
        <div
          className="flex w-fit max-w-full flex-wrap items-center gap-x-1 rounded-xl bg-card/95 px-2 text-foreground backdrop-blur-sm"
          role="group"
          aria-label="Popular Indian metros"
        >
          <span className="px-2 text-xs font-medium text-muted-foreground">Quick cities</span>
          {POPULAR_METROS.map((metro) => {
            const isCurrent =
              city?.name === metro.name && city.region === metro.region && !city.locality;
            return (
              <button
                key={metro.query}
                type="button"
                disabled={interactionLocked}
                onClick={() => {
                  setOpenReason("submit");
                  setDismissedMatches(null);
                  setPopoverDismissed(false);
                  onSearch(metro.query);
                }}
                aria-pressed={isCurrent}
                className="group relative inline-flex min-h-11 items-center rounded-md px-2.5 pr-5 text-sm font-medium transition-colors hover:enabled:text-station hover:enabled:underline hover:enabled:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring aria-pressed:text-station motion-reduce:transition-none"
              >
                {metro.name}
                <span
                  aria-hidden="true"
                  className="absolute right-2 size-1.5 rounded-full bg-station opacity-0 transition-opacity group-aria-pressed:opacity-100 motion-reduce:transition-none"
                />
              </button>
            );
          })}
        </div>

        {matches && matches.length > 0 && !popoverOpen && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2"
            role="region"
            aria-label="Matching Indian places"
          >
            <span className="text-xs font-medium text-muted-foreground">
              {matches.length} matching places found
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setOpenReason("submit");
                setDismissedMatches(null);
                setPopoverDismissed(false);
              }}
            >
              Show choices
            </Button>
          </div>
        )}

        {matches && matches.length === 0 && !popoverOpen && (
          <p
            className="rounded-md border border-border/90 bg-card px-3 py-2 text-sm text-muted-foreground shadow-2xs"
            role="status"
          >
            {stateMatch
              ? `${stateMatch.name} is an Indian state or union territory — search for a city or town in ${stateMatch.name} (e.g., ${stateMatch.examples.join(", ")}).`
              : "No matching Indian cities or towns found. Check the spelling or try a nearby town."}
          </p>
        )}

        {locationNotice && (
          <Alert className="border-model-border bg-model-surface/55 text-foreground" role="status">
            <LocateFixed className="size-4 text-model" aria-hidden="true" />
            <AlertTitle className="text-sm font-medium">Location update</AlertTitle>
            <AlertDescription className="text-xs text-muted-foreground">
              {locationNotice}
            </AlertDescription>
          </Alert>
        )}

        {searchError && !showResultsPopover && (
          <Alert
            id="city-search-error"
            variant="destructive"
            className="border-danger-border bg-danger-surface text-destructive"
          >
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>City search problem</AlertTitle>
            <AlertDescription>{searchError}</AlertDescription>
          </Alert>
        )}
    </div>
  );
}
