"use client";

import type { FormEvent } from "react";
import {
  Baby,
  Bike,
  Briefcase,
  CalendarClock,
  Car,
  Compass,
  GraduationCap,
  HeartHandshake,
  Home,
  Leaf,
  Loader2,
  Sparkles,
  Sun,
  TrainFront,
  Users,
  Wind,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { GlassCard } from "@/components/ui/glass-card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { TiltCard } from "@/components/ui/tilt-card";
import { commutes, members, priorities, type Profile } from "@/lib/contracts";
import { cn } from "@/lib/utils";

const MEMBER_META: Record<
  (typeof members)[number],
  { icon: typeof Baby; hint: string }
> = {
  Children: { icon: Baby, hint: "Play spaces and outdoor activity timing" },
  "Older adults": { icon: HeartHandshake, hint: "Shared sitting rooms and daily breaks" },
  "Working adults": { icon: Briefcase, hint: "Work breaks and regular travel" },
  Students: { icon: GraduationCap, hint: "School commute and outdoor breaks" },
};

const COMMUTE_META: Record<
  Profile["commute"],
  { icon: typeof Car; hint: string }
> = {
  "No regular commute": { icon: Home, hint: "Mostly at home or occasional errands" },
  "Car or two-wheeler": { icon: Car, hint: "Personal vehicle or two-wheeler" },
  "Shared ride": { icon: Users, hint: "Carpool or shared cab" },
  "Public transport": { icon: TrainFront, hint: "Metro, bus, or suburban rail" },
  "Walking or cycling": { icon: Bike, hint: "On foot or by bicycle" },
};

const PRIORITY_META: Record<
  Profile["priority"],
  { icon: typeof CalendarClock; hint: string }
> = {
  "Flexible errands": {
    icon: CalendarClock,
    hint: "Shift timing or combine routine trips",
  },
  "Outdoor activity": {
    icon: Sun,
    hint: "Plan discretionary outdoor time carefully",
  },
  "Indoor air": {
    icon: Wind,
    hint: "Prioritize indoor particulate source control",
  },
  "Lower-emission travel": {
    icon: Leaf,
    hint: "Favor shared, transit, or consolidated trips",
  },
};

interface HouseholdProfileFormProps {
  profile: Profile;
  validationError: string;
  disabled: boolean;
  generating: boolean;
  canGenerate: boolean;
  onToggleMember: (member: (typeof members)[number]) => void;
  onCommuteChange: (commute: Profile["commute"]) => void;
  onPriorityChange: (priority: Profile["priority"]) => void;
  onSubmit: (event: FormEvent) => void;
}

export function HouseholdProfileForm({
  profile,
  validationError,
  disabled,
  generating,
  canGenerate,
  onToggleMember,
  onCommuteChange,
  onPriorityChange,
  onSubmit,
}: HouseholdProfileFormProps) {
  const showMissingMembersError = Boolean(validationError && profile.members.length === 0);
  const SelectedCommuteIcon = COMMUTE_META[profile.commute].icon;

  return (
    <GlassCard>
      <CardHeader className="border-b border-border/80 px-5 py-4">
        <CardTitle className="text-xl font-semibold tracking-tight text-foreground">
          Your household
        </CardTitle>
        <CardDescription className="text-sm text-muted-foreground">
          Tailor daily routine, indoor air, and travel actions to who is at home.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-5">
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <FieldGroup className="gap-5">
            {/* Household member checkboxes */}
            <FieldSet data-invalid={showMissingMembersError || undefined}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FieldLegend
                  variant="label"
                  className="mb-0 flex items-center gap-1.5 text-sm font-semibold text-foreground"
                >
                  <Users className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span>Household members</span>
                </FieldLegend>
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-md text-[11px] font-medium transition-colors",
                    profile.members.length > 0
                      ? "border-station-border bg-station-surface/80 text-station"
                      : "border-border/80 bg-(--glass-cell-bg) text-muted-foreground"
                  )}
                >
                  {profile.members.length > 0
                    ? `${profile.members.length} selected`
                    : "Choose 1 or more"}
                </Badge>
              </div>
              <FieldDescription className="text-xs text-muted-foreground">
                Select at least one group that applies to your home.
              </FieldDescription>

              <div
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                data-slot="checkbox-group"
                aria-describedby={showMissingMembersError ? "household-members-error" : undefined}
              >
                {members.map((member) => {
                  const id = `member-${member.toLowerCase().replace(/\s+/g, "-")}`;
                  const checked = profile.members.includes(member);
                  const { icon: Icon, hint } = MEMBER_META[member];

                  return (
                    <TiltCard
                      key={member}
                      maxTilt={3.5}
                      hoverScale={1.01}
                      glareOpacity={0.1}
                      className="rounded-xl"
                    >
                      <Field
                        orientation="vertical"
                        data-invalid={showMissingMembersError || undefined}
                        className={cn(
                          "relative h-full justify-between gap-2.5 rounded-xl border p-3.5 backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/60 has-[:focus-visible]:ring-offset-1",
                          checked
                            ? "border-station bg-station-surface/90 text-foreground ring-1 ring-station/25 shadow-[inset_0_1px_0_var(--glass-rim-highlight),0_4px_14px_-4px_rgba(27,94,67,0.18)] dark:border-primary dark:bg-station-surface/95 dark:ring-primary/30 dark:shadow-[inset_0_1px_0_rgba(241,243,245,0.14),0_6px_18px_-6px_rgba(0,0,0,0.45)]"
                            : showMissingMembersError
                              ? "border-destructive/55 bg-(--glass-cell-bg) text-foreground shadow-[inset_0_1px_0_var(--glass-top-highlight)] hover:border-destructive/80 hover:bg-(--glass-subcard-bg)"
                              : "border-border/80 bg-(--glass-cell-bg) text-foreground shadow-[inset_0_1px_0_var(--glass-top-highlight)] hover:border-station-border/70 hover:bg-(--glass-subcard-bg)"
                        )}
                      >
                        <div className="flex w-full items-start justify-between gap-2">
                          <div
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-lg border transition-colors duration-150 motion-reduce:transition-none",
                              checked
                                ? "border-station-border/80 bg-primary/12 text-station dark:border-primary/45 dark:bg-primary/20 dark:text-primary"
                                : "border-border/75 bg-card/85 text-muted-foreground"
                            )}
                            aria-hidden="true"
                          >
                            <Icon className="size-[18px]" strokeWidth={1.85} />
                          </div>

                          <Checkbox
                            id={id}
                            checked={checked}
                            disabled={disabled}
                            onCheckedChange={() => onToggleMember(member)}
                            aria-invalid={showMissingMembersError || undefined}
                            className="relative z-10 mt-0.5 size-4.5 rounded-[5px]"
                          />
                        </div>

                        <FieldContent className="gap-1">
                          <FieldLabel
                            htmlFor={id}
                            className="cursor-pointer text-sm font-semibold leading-tight tracking-tight text-foreground after:absolute after:inset-0"
                          >
                            <span>{member}</span>
                          </FieldLabel>
                          <span className="text-xs leading-relaxed font-normal text-muted-foreground">
                            {hint}
                          </span>
                        </FieldContent>
                      </Field>
                    </TiltCard>
                  );
                })}
              </div>

              {showMissingMembersError && (
                <FieldError id="household-members-error">{validationError}</FieldError>
              )}
            </FieldSet>

            <Separator />

            {/* Typical commute Select */}
            <Field>
              <FieldLabel
                htmlFor="commute-select"
                className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
              >
                <Car className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>Typical commute</span>
              </FieldLabel>
              <Select
                value={profile.commute}
                onValueChange={(value) => onCommuteChange(value as Profile["commute"])}
                disabled={disabled}
              >
                <SelectTrigger
                  id="commute-select"
                  className="min-h-12 w-full rounded-xl border-border/80 bg-(--glass-cell-bg) px-3 py-2 text-sm text-foreground shadow-[inset_0_1px_0_var(--glass-top-highlight)] backdrop-blur-md hover:border-station-border/70 hover:bg-(--glass-subcard-bg) data-[state=open]:border-station data-[state=open]:bg-(--glass-subcard-bg) data-[state=open]:ring-2 data-[state=open]:ring-station/20 dark:bg-(--glass-cell-bg) dark:hover:bg-(--glass-subcard-bg) dark:data-[state=open]:border-primary dark:data-[state=open]:ring-primary/25"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="grid size-7 shrink-0 place-items-center rounded-lg border border-station-border/70 bg-primary/10 text-station dark:border-primary/40 dark:bg-primary/15 dark:text-primary"
                    >
                      <SelectedCommuteIcon className="size-4" strokeWidth={1.85} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-left font-medium">
                      <SelectValue placeholder="Choose your regular commute" />
                    </span>
                  </div>
                </SelectTrigger>
                <SelectContent position="popper" sideOffset={6} align="start">
                  {commutes.map((commute) => {
                    const { icon: CommuteIcon, hint } = COMMUTE_META[commute];
                    return (
                      <SelectItem
                        key={commute}
                        value={commute}
                        icon={<CommuteIcon className="size-4" strokeWidth={1.85} />}
                        description={hint}
                      >
                        {commute}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <FieldDescription className="text-xs text-muted-foreground">
                Determines eligible travel and errand recommendations.
              </FieldDescription>
            </Field>

            {/* Daily priority RadioGroup */}
            <FieldSet>
              <FieldLegend
                id="daily-priority-legend"
                variant="label"
                className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-foreground"
              >
                <Compass className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>What matters most today</span>
              </FieldLegend>

              <RadioGroup
                value={profile.priority}
                aria-labelledby="daily-priority-legend"
                onValueChange={(value) => onPriorityChange(value as Profile["priority"])}
                onKeyDown={(event) => {
                  if (disabled) return;
                  let delta = 0;
                  if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                    delta = 1;
                  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    delta = -1;
                  } else {
                    return;
                  }
                  event.preventDefault();
                  const currentIndex = priorities.indexOf(profile.priority);
                  const baseIndex = currentIndex >= 0 ? currentIndex : 0;
                  const nextIndex = (baseIndex + delta + priorities.length) % priorities.length;
                  const nextPriority = priorities[nextIndex];
                  const nextId = `priority-${nextPriority.toLowerCase().replace(/\s+/g, "-")}`;
                  onPriorityChange(nextPriority);
                  document.getElementById(nextId)?.focus();
                }}
                disabled={disabled}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                {priorities.map((priority) => {
                  const id = `priority-${priority.toLowerCase().replace(/\s+/g, "-")}`;
                  const selected = profile.priority === priority;
                  const { icon: Icon, hint } = PRIORITY_META[priority];

                  return (
                    <TiltCard
                      key={priority}
                      maxTilt={3.5}
                      hoverScale={1.01}
                      glareOpacity={0.1}
                      className="rounded-xl"
                    >
                      <Field
                        orientation="horizontal"
                        className={cn(
                          "relative h-full items-start gap-2.5 rounded-xl border p-3 backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/60 has-[:focus-visible]:ring-offset-1",
                          selected
                            ? "border-station bg-station-surface/90 text-foreground ring-1 ring-station/25 shadow-[inset_0_1px_0_var(--glass-rim-highlight),0_4px_14px_-4px_rgba(27,94,67,0.18)] dark:border-primary dark:bg-station-surface/95 dark:ring-primary/30 dark:shadow-[inset_0_1px_0_rgba(241,243,245,0.14),0_6px_18px_-6px_rgba(0,0,0,0.45)]"
                            : "border-border/80 bg-(--glass-cell-bg) text-foreground shadow-[inset_0_1px_0_var(--glass-top-highlight)] hover:border-station-border/70 hover:bg-(--glass-subcard-bg)"
                        )}
                      >
                        <div
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-lg border transition-colors duration-150 motion-reduce:transition-none",
                            selected
                              ? "border-station-border/80 bg-primary/12 text-station dark:border-primary/45 dark:bg-primary/20 dark:text-primary"
                              : "border-border/75 bg-card/85 text-muted-foreground"
                          )}
                          aria-hidden="true"
                        >
                          <Icon className="size-4" strokeWidth={1.85} />
                        </div>

                        <FieldContent className="min-w-0 flex-1 gap-0.5">
                          <FieldLabel
                            htmlFor={id}
                            className="cursor-pointer text-sm font-semibold leading-tight tracking-tight text-foreground after:absolute after:inset-0"
                          >
                            <span>{priority}</span>
                          </FieldLabel>
                          <span className="text-xs leading-snug font-normal text-muted-foreground">
                            {hint}
                          </span>
                        </FieldContent>

                        <RadioGroupItem
                          id={id}
                          value={priority}
                          className="relative z-10 mt-0.5 size-4.5 shrink-0"
                        />
                      </Field>
                    </TiltCard>
                  );
                })}
              </RadioGroup>
            </FieldSet>
          </FieldGroup>

          {/* Selected profile summary strip */}
          <div
            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/85 bg-(--glass-cell-bg) px-3 py-2.5 text-xs"
            aria-label="Selected household profile summary"
          >
            <span className="font-medium text-muted-foreground">Selected profile:</span>
            {profile.members.length > 0 ? (
              profile.members.map((member) => (
                <Badge
                  key={member}
                  variant="outline"
                  className="rounded-md border-station-border bg-card text-station"
                >
                  {member}
                </Badge>
              ))
            ) : (
              <span className="font-medium text-destructive">Select at least one member</span>
            )}
            <Badge variant="outline" className="rounded-md bg-card text-muted-foreground">
              {profile.commute}
            </Badge>
            <Badge variant="outline" className="rounded-md bg-card text-muted-foreground">
              {profile.priority}
            </Badge>
          </div>

          <div className="space-y-2">
            <Button
              type="submit"
              size="lg"
              className="min-h-11 w-full text-sm font-semibold"
              disabled={!canGenerate || generating}
              aria-describedby="plan-privacy-note"
            >
              {generating ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-4" aria-hidden="true" />
              )}
              <span>{generating ? "Generating action plan…" : "Generate action plan"}</span>
            </Button>
            <p id="plan-privacy-note" className="text-xs leading-relaxed text-muted-foreground">
              Household categories and available recent outdoor readings are sent to Google Gemini
              only when you click Generate action plan.
            </p>
          </div>
        </form>
      </CardContent>
    </GlassCard>
  );
}
