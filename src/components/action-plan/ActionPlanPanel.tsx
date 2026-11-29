"use client";

import {
  Activity,
  AlertTriangle,
  Bus,
  CheckCircle2,
  Clock,
  House,
  Info,
  Loader2,
  RotateCw,
  ShieldAlert,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GlassCard } from "@/components/ui/glass-card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { TiltCard } from "@/components/ui/tilt-card";
import {
  ACTION_BENEFIT_SUMMARY,
  getRelevantCircumstances,
  PLAN_BASIS_COPY,
  type ActionPlanErrorInfo,
} from "@/lib/plan-presentation";
import { summarizeDataFreshness } from "@/lib/air-quality-presentation";
import type { AirQuality, City, Plan, Profile } from "@/lib/contracts";
import { cn } from "@/lib/utils";

interface ActionPlanPanelProps {
  city: City | null;
  air?: AirQuality | null;
  profile: Profile;
  plan: Plan | null;
  generating: boolean;
  planError: string;
  planErrorInfo?: ActionPlanErrorInfo | null;
  canRetry: boolean;
  onRetry: () => void;
}

const ACTION_CATEGORIES = [
  {
    type: "routine" as const,
    category: "Daily routine",
    focusLabel: "Outdoor timing",
    icon: Activity,
    previewDescription:
      "Adjusts outdoor play, breaks, or routes around recent local readings.",
  },
  {
    type: "indoor" as const,
    category: "Indoor air",
    focusLabel: "Home environment",
    icon: House,
    previewDescription:
      "Focuses on kitchen exhaust, reducing indoor smoke, and spaces used by children or older adults.",
  },
  {
    type: "travel" as const,
    category: "Travel and commute",
    focusLabel: "Everyday trips",
    icon: Bus,
    previewDescription:
      "Matches your usual travel mode with practical ways to combine or share trips.",
  },
] as const;

function ErrorKindIcon({
  kind,
  className,
}: {
  kind?: ActionPlanErrorInfo["kind"];
  className?: string;
}) {
  switch (kind) {
    case "timeout":
      return <Clock className={className} aria-hidden="true" />;
    case "rate-limit":
      return <ShieldAlert className={className} aria-hidden="true" />;
    case "network":
      return <WifiOff className={className} aria-hidden="true" />;
    default:
      return <AlertTriangle className={className} aria-hidden="true" />;
  }
}

export function ActionPlanPanel({
  city,
  air = null,
  profile,
  plan,
  generating,
  planError,
  planErrorInfo = null,
  canRetry,
  onRetry,
}: ActionPlanPanelProps) {
  if (generating) {
    return (
      <section aria-labelledby="heading-action-plan-loading">
        <GlassCard
          aria-busy="true"
          className="border-station-border/80 dark:border-primary/40"
        >
          <CardHeader className="border-b border-station-border/65 bg-station-surface/65 px-5 py-4 dark:border-border/80 dark:bg-station-surface/55">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Loader2
                    className="size-4 shrink-0 animate-spin text-station motion-reduce:animate-none dark:text-primary"
                    aria-hidden="true"
                  />
                  <CardTitle
                    id="heading-action-plan-loading"
                    className="text-xl font-semibold tracking-tight text-foreground"
                  >
                    Creating your household action plan{city ? ` for ${city.name}` : ""}…
                  </CardTitle>
                </div>
                <CardDescription className="text-sm text-muted-foreground">
                  Reviewing recent local readings and your selected household profile to choose
                  practical steps for daily routine, indoor air, and travel.
                </CardDescription>
              </div>

              <Badge
                variant="outline"
                className="w-fit shrink-0 rounded-md border-station-border/80 bg-card/85 px-2.5 py-1 text-xs font-medium text-station dark:border-primary/45 dark:bg-card/85 dark:text-primary"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Request in progress</span>
              </Badge>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-muted-foreground">Active context:</span>
              {city && (
                <Badge variant="outline" className="rounded-md bg-card/85 text-foreground">
                  {city.name}
                </Badge>
              )}
              {profile.members.map((member) => (
                <Badge
                  key={member}
                  variant="outline"
                  className="rounded-md border-station-border/75 bg-card/85 text-station dark:text-primary"
                >
                  {member}
                </Badge>
              ))}
              <Badge variant="outline" className="rounded-md bg-card/85 text-muted-foreground">
                {profile.commute}
              </Badge>
              <Badge variant="outline" className="rounded-md bg-card/85 text-muted-foreground">
                {profile.priority}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-5">
            <div className="grid gap-4 lg:grid-cols-3">
              {ACTION_CATEGORIES.map(({ type, category, focusLabel, icon: Icon }) => (
                <div
                  key={type}
                  className="flex flex-col justify-between rounded-xl border border-border/80 bg-(--glass-subcard-bg) p-4.5 shadow-[inset_0_1px_0_var(--glass-top-highlight)]"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="grid size-9 shrink-0 place-items-center rounded-lg border border-station-border/70 bg-primary/10 text-station dark:border-primary/40 dark:bg-primary/15 dark:text-primary"
                        aria-hidden="true"
                      >
                        <Icon className="size-4" strokeWidth={1.85} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-foreground">{category}</h3>
                        <p className="text-xs text-muted-foreground">{focusLabel}</p>
                      </div>
                    </div>

                    <Separator />

                    <div className="space-y-2">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-5 w-11/12" />
                      <Skeleton className="h-5 w-2/3" />
                    </div>

                    <div className="space-y-2 rounded-lg border border-border/75 bg-(--glass-cell-bg) p-3.5">
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3.5 w-5/6" />
                      <Skeleton className="h-3.5 w-3/4" />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-border/70 pt-3">
                    <Skeleton className="h-5 w-16 rounded-md" />
                    <Skeleton className="h-5 w-24 rounded-md" />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-border/80 bg-(--glass-cell-bg) px-3.5 py-2.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                Waiting for the live Gemini recommendation response. Generating a new plan is
                locked until this request finishes or you switch cities or household options.
              </span>
            </div>
          </CardContent>
        </GlassCard>
      </section>
    );
  }

  if (planError) {
    const resolvedTitle = planErrorInfo?.title || "Could not create your action plan";
    const resolvedMessage = planErrorInfo?.message || planError;
    const resolvedGuidance =
      planErrorInfo?.guidance ||
      "Try clicking Retry action plan in a moment. The outdoor readings above remain available.";

    return (
      <section aria-labelledby="heading-action-plan-error">
        <GlassCard className="border-danger-border/90">
          <CardHeader className="border-b border-danger-border/80 bg-danger-surface/65 px-5 py-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle
                  id="heading-action-plan-error"
                  className="text-lg font-semibold text-destructive"
                >
                  Action plan unavailable
                </CardTitle>
                <CardDescription className="text-sm text-destructive/90">
                  The recommendation request could not be completed right now.
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className="w-fit rounded-md border-danger-border bg-card/85 px-2.5 py-1 text-xs font-medium text-destructive"
              >
                <ErrorKindIcon kind={planErrorInfo?.kind} className="size-3.5" />
                <span>Request failed</span>
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-5">
            <Alert
              variant="destructive"
              className="border-danger-border bg-danger-surface text-destructive"
            >
              <ErrorKindIcon kind={planErrorInfo?.kind} className="size-4" />
              <AlertTitle className="font-semibold">{resolvedTitle}</AlertTitle>
              <AlertDescription className="mt-1 space-y-2.5">
                <p className="text-sm font-medium text-destructive">{resolvedMessage}</p>
                <p className="text-xs leading-relaxed text-destructive/90">{resolvedGuidance}</p>
                {canRetry && (
                  <div className="pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onRetry}
                      className="min-h-11 border-danger-border bg-card text-destructive hover:bg-danger-surface"
                    >
                      <RotateCw className="size-4" aria-hidden="true" />
                      <span>Retry action plan</span>
                    </Button>
                  </div>
                )}
              </AlertDescription>
            </Alert>
          </CardContent>
        </GlassCard>
      </section>
    );
  }

  if (!plan) {
    return (
      <section aria-labelledby="heading-action-plan-preview">
        <GlassCard>
          <CardHeader className="border-b border-border/75 bg-(--glass-subcard-bg)/60 px-5 py-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle
                  id="heading-action-plan-preview"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  Personalized household action plan
                </CardTitle>
                <CardDescription className="mt-1 text-sm text-muted-foreground">
                  Select your household members and preferences above, then click Generate action
                  plan to get tailored steps for daily routine, indoor air, and travel.
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className="w-fit shrink-0 rounded-md border-dashed border-station-border/80 bg-card/75 px-2.5 py-1 text-xs font-medium text-muted-foreground"
              >
                <span>Preview</span>
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-5">
            <div className="grid gap-4 md:grid-cols-3">
              {ACTION_CATEGORIES.map(({ type, category, focusLabel, icon: Icon, previewDescription }) => (
                <div
                  key={type}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-dashed border-station-border/70 bg-(--glass-subcard-bg)/85 p-4 shadow-[inset_0_1px_0_var(--glass-top-highlight)]"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="grid size-9 shrink-0 place-items-center rounded-lg border border-border/80 bg-card/85 text-station dark:text-primary"
                        aria-hidden="true"
                      >
                        <Icon className="size-4" strokeWidth={1.85} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-foreground">{category}</h3>
                        <p className="text-xs text-muted-foreground">{focusLabel}</p>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {previewDescription}
                    </p>
                  </div>

                  <div className="border-t border-dashed border-border/75 pt-2.5 text-[11px] font-medium text-muted-foreground">
                    Generated after you click Generate action plan
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </GlassCard>
      </section>
    );
  }

  return <GeneratedPlan city={city} air={air} profile={profile} plan={plan} />;
}

function GeneratedPlan({ city, air, profile, plan }: {
  city: City | null;
  air: AirQuality | null;
  evaluatedAt?: number;
  profile: Profile;
  plan: Plan;
}) {
  const fromGemini = plan.source === "gemini";
  const isFallback = plan.source === "fallback";
  const isLimited = plan.basis === "limited";
  const freshnessSummary = air
    ? summarizeDataFreshness(air, plan.evaluatedAt, { useStoredFreshness: true })
    : null;

  const cards = ACTION_CATEGORIES.map((meta) => ({
    ...meta,
    action: plan.actions[meta.type],
  }));

  return (
    <section aria-labelledby="heading-action-plan">
      <GlassCard className="border-station-border/85 dark:border-primary/40">
        <CardHeader className="border-b border-station-border/70 bg-station-surface/80 px-5 py-4 dark:border-border/85 dark:bg-station-surface/75">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle
                id="heading-action-plan"
                className="text-xl font-semibold tracking-tight text-foreground"
              >
                Your household action plan{city ? ` · ${city.name}` : ""}
              </CardTitle>
              <CardDescription className="mt-0.5 text-sm text-muted-foreground">
                Practical steps for your daily routine, indoor air, and travel today.
              </CardDescription>
            </div>

            {fromGemini ? (
              <Badge
                variant="outline"
                className="w-fit shrink-0 rounded-md border-station-border/85 bg-card/90 px-2.5 py-1 text-xs font-medium text-station shadow-2xs dark:border-primary/45 dark:bg-card/85 dark:text-primary"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Personalized with Gemini</span>
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="w-fit shrink-0 rounded-md border-warning-border bg-warning-surface px-2.5 py-1 text-xs font-medium text-warning"
              >
                <ShieldAlert className="size-3.5" aria-hidden="true" />
                <span>{isFallback ? "General guidance" : "Unverified source"}</span>
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-5">
          <Alert
            className={cn(
              isLimited || isFallback
                ? "border-warning-border bg-warning-surface/90 text-warning"
                : "border-station-border/65 bg-(--glass-cell-bg) text-foreground shadow-2xs"
            )}
          >
            {isLimited || isFallback ? (
              <AlertTriangle className="size-4" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-4 text-station dark:text-primary" aria-hidden="true" />
            )}
            <AlertTitle className="text-sm font-semibold">
              {fromGemini ? "How this plan was built" : "Fallback notice"}
            </AlertTitle>
            <AlertDescription className="space-y-1 text-xs leading-relaxed text-current/90">
              <p>
                {fromGemini
                  ? PLAN_BASIS_COPY[plan.basis]
                  : isFallback
                    ? "General guidance shown because AI selection was unavailable."
                    : "Recommendation source could not be verified."}
              </p>
              {fromGemini && Boolean(freshnessSummary?.details.length) && (
                <p className="text-current/85">Readings marked delayed, stale or unverified at generation did not contribute to this plan.</p>
              )}
            </AlertDescription>
          </Alert>

          <div className="grid gap-4 lg:grid-cols-3">
            {cards.map(({ type, category, focusLabel, icon: Icon, action }) => {
              const circumstances = getRelevantCircumstances(type, profile, plan);
              const helpSummary = ACTION_BENEFIT_SUMMARY[action.id];

              return (
                <TiltCard
                  key={type}
                  maxTilt={2.5}
                  hoverScale={1.008}
                  glareOpacity={0.08}
                  className="h-full rounded-xl"
                >
                  <article className="flex h-full flex-col justify-between rounded-xl border border-border/85 bg-(--glass-subcard-bg) p-4.5 shadow-[inset_0_1px_0_var(--glass-top-highlight),0_4px_16px_-6px_rgba(0,0,0,0.08)] dark:shadow-[inset_0_1px_0_rgba(241,243,245,0.08),0_8px_22px_-8px_rgba(0,0,0,0.45)]">
                    <div className="space-y-3.5">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="grid size-9 shrink-0 place-items-center rounded-lg border border-station-border/80 bg-primary/12 text-station dark:border-primary/45 dark:bg-primary/20 dark:text-primary"
                          aria-hidden="true"
                        >
                          <Icon className="size-4" strokeWidth={1.85} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-foreground">{category}</h3>
                          <p className="text-xs text-muted-foreground">{focusLabel}</p>
                        </div>
                      </div>

                      <Separator />

                      <div>
                        <div className="text-xs font-medium text-muted-foreground">
                          Recommended step
                        </div>
                        <h4 className="mt-1 text-base font-semibold leading-snug tracking-tight text-foreground">
                          {action.title}
                        </h4>
                      </div>

                      <div className="rounded-lg border border-border/80 bg-(--glass-cell-bg) p-3.5">
                        <div className="text-xs font-semibold text-foreground">Why this helps</div>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {action.why}
                        </p>
                        {helpSummary && (
                          <p className="mt-2 border-t border-border/70 pt-2 text-xs leading-relaxed text-foreground">
                            <span className="font-semibold">Key benefit:</span> {helpSummary}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-border/70 pt-3">
                      <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                        Tailored for
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {circumstances.map((tag) => (
                          <Badge
                            key={tag}
                            variant="secondary"
                            className="rounded-md text-[11px] font-medium text-secondary-foreground"
                          >
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </article>
                </TiltCard>
              );
            })}
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-border/80 bg-(--glass-cell-bg) px-3.5 py-2.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              Indoor advice is general. Outdoor station and model readings do not measure the air
              inside your home.
            </span>
          </div>
        </CardContent>
      </GlassCard>
    </section>
  );
}
