"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ActionPlanPanel } from "@/components/action-plan/ActionPlanPanel";
import { AirQualityDashboard } from "@/components/air-quality/AirQualityDashboard";
import { AtmosphericBackground } from "@/components/atmosphere/AtmosphericBackground";
import { CloudLayers } from "@/components/atmosphere/CloudLayers";
import { AboutDataSection } from "@/components/guidance/AboutDataSection";
import { HealthSafetySection } from "@/components/guidance/HealthSafetySection";
import { HouseholdProfileForm } from "@/components/household/HouseholdProfileForm";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader, type AppViewTab } from "@/components/layout/SiteHeader";
import { LocationSelector } from "@/components/location/LocationSelector";
import { useTheme } from "@/components/theme/ThemeProvider";
import { computeAtmosphereState } from "@/lib/atmosphere";
import { useCitySearch } from "@/components/location/useCitySearch";
import { useAirQuality } from "@/components/air-quality/useAirQuality";
import { useActionPlan } from "@/components/action-plan/useActionPlan";
import { members, type Profile } from "@/lib/contracts";

const INITIAL_PROFILE: Profile = {
  members: [],
  commute: "No regular commute",
  priority: "Flexible errands",
};

export function VayuSaathiApp() {
  const [activeTab, setActiveTab] = useState<AppViewTab>("assistant");
  const [profile, setProfile] = useState<Profile>(INITIAL_PROFILE);
  const { resolvedTheme } = useTheme();
  const actionPlan = useActionPlan();
  const location = useCitySearch(handleCitySelected);
  const { city, locationOrigin } = location;
  const airQuality = useAirQuality(city?.id);
  const { air, airCheckedAt, airError, loadingAir } = airQuality;
  const { savedPlan, generating } = actionPlan;
  const plan = savedPlan?.plan ?? null;
  const planError = actionPlan.error?.message ?? "";
  const atmosphere = useMemo(
    () => computeAtmosphereState({ city, air, loading: loadingAir, theme: resolvedTheme, now: airCheckedAt }),
    [city, air, loadingAir, resolvedTheme, airCheckedAt]
  );

  function handleCitySelected(changed: boolean) {
    setActiveTab("assistant");
    if (changed) {
      actionPlan.reset();
      airQuality.clear();
    }
  }

  function refreshAirReadings() {
    if (!city) return;
    actionPlan.reset();
    airQuality.refresh();
  }

  function toggleMember(member: (typeof members)[number]) {
    actionPlan.reset();
    setProfile((prev) => {
      const exists = prev.members.includes(member);
      const updated = exists ? prev.members.filter((m) => m !== member) : [...prev.members, member];
      return { ...prev, members: updated };
    });
  }

  function updateCommute(commute: Profile["commute"]) {
    actionPlan.reset();
    setProfile((prev) => ({ ...prev, commute }));
  }

  function updatePriority(priority: Profile["priority"]) {
    actionPlan.reset();
    setProfile((prev) => ({ ...prev, priority }));
  }

  async function requestActionPlan() {
    if (!city || loadingAir) return;
    await actionPlan.generate(city.id, profile, airQuality.acceptPlanReadings);
  }

  function handlePlanSubmit(event: FormEvent) {
    event.preventDefault();
    void requestActionPlan();
  }

  return (
    <Tabs
      data-vayusaathi-shell=""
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
              query={location.query}
              onQueryChange={location.changeQuery}
              matches={location.matches}
              onDismissMatches={location.dismissMatches}
              city={city}
              searching={location.searching}
              submitting={location.submitting}
              locating={location.locating}
              searchError={location.searchError}
              locationNotice={location.locationNotice}
              onSearch={(term) => void location.search(term)}
              onChooseCity={location.chooseCity}
              onUseLocation={location.useCurrentLocation}
              onClearSearch={location.clearSearch}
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
                air={savedPlan?.air ?? air}
                profile={profile}
                plan={plan}
                generating={generating}
                planError={profile.members.length > 0 ? planError : ""}
                planErrorInfo={profile.members.length > 0 ? actionPlan.error?.detail : null}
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
