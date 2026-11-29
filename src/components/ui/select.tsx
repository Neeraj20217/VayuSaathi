"use client"

import * as React from "react"
import { cn } from "cn"
import { Select as SelectPrimitive } from "radix-ui"
import { ChevronDownIcon, CheckIcon, ChevronUpIcon } from "lucide-react"

function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />
}

function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn("scroll-my-1 p-1", className)}
      {...props}
    />
  )
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default"
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "group/select-trigger flex w-fit items-center justify-between gap-2 rounded-xl border border-input bg-transparent py-2 pr-2.5 pl-3 text-sm whitespace-nowrap shadow-xs transition-[color,background-color,border-color,box-shadow] duration-150 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:min-h-11 data-[size=sm]:min-h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground transition-transform duration-150 group-data-[state=open]/select-trigger:rotate-180 motion-reduce:transition-none" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectInertSync({
  restoreRef,
}: {
  restoreRef: React.MutableRefObject<() => void>
}) {
  const markerRef = React.useRef<HTMLSpanElement>(null)

  React.useEffect(() => {
    const content = markerRef.current?.closest('[data-slot="select-content"]')
    const shell = document.querySelector<HTMLElement>("[data-vayusaathi-shell]")
    if (!content || !shell) return

    const selector = '[data-aria-hidden="true"][aria-hidden="true"]'
    const owned = new Set<HTMLElement>()
    const syncInert = () => {
      for (const node of owned) {
        if (!shell.contains(node) || !node.matches(selector)) {
          node.inert = false
          owned.delete(node)
        }
      }
      const hiddenNodes = [...shell.querySelectorAll<HTMLElement>(selector)]
      if (shell.matches(selector)) hiddenNodes.push(shell)
      for (const node of hiddenNodes) {
        if (!node.contains(content) && !node.inert) {
          node.inert = true
          owned.add(node)
        }
      }
    }
    const observer = new MutationObserver(syncInert)
    const restore = () => {
      observer.disconnect()
      for (const node of owned) node.inert = false
      owned.clear()
    }
    restoreRef.current = restore
    // Mirror Radix hiding within the app shell. Leave independently portaled overlays alone.
    observer.observe(shell, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ["data-aria-hidden", "aria-hidden"],
    })
    syncInert()

    return restore
  }, [restoreRef])

  return <span ref={markerRef} className="hidden" aria-hidden="true" />
}

function SelectContent({
  className,
  children,
  position = "popper",
  align = "start",
  sideOffset = 6,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  const restoreRef = React.useRef<() => void>(() => {})

  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        data-align-trigger={position === "item-aligned"}
        onCloseAutoFocus={(event) => {
          restoreRef.current()
          onCloseAutoFocus?.(event)
        }}
        className={cn(
          "relative z-50 max-h-[min(var(--radix-select-content-available-height),22rem)] min-w-36 origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-xl border border-(--glass-border) bg-(--glass-chrome-bg) p-1 text-popover-foreground shadow-[0_12px_32px_-8px_rgba(25,55,44,0.22),inset_0_1px_0_var(--glass-rim-highlight)] ring-1 ring-border/50 backdrop-blur-xl duration-150 dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(241,243,245,0.12)] data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-1.5 data-[side=left]:slide-in-from-right-1.5 data-[side=right]:slide-in-from-left-1.5 data-[side=top]:slide-in-from-bottom-1.5 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 motion-reduce:animate-none",
          position === "popper" &&
            "w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)] data-[side=bottom]:translate-y-0.5 data-[side=left]:-translate-x-0.5 data-[side=right]:translate-x-0.5 data-[side=top]:-translate-y-0.5",
          className
        )}
        position={position}
        align={align}
        sideOffset={sideOffset}
        {...props}
      >
        <SelectInertSync restoreRef={restoreRef} />
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          data-position={position}
          className={cn(
            "space-y-0.5",
            position === "popper" && "w-full min-w-(--radix-select-trigger-width)"
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("px-2 py-1.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  icon,
  description,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item> & {
  icon?: React.ReactNode
  description?: string
}) {
  const contentId = React.useId()

  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      {...(description ? { "aria-labelledby": contentId } : {})}
      className={cn(
        "group/select-item relative flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent py-2 pr-9 pl-2.5 text-sm outline-hidden select-none transition-colors duration-100 motion-reduce:transition-none",
        "hover:bg-muted/75 focus:bg-muted/90 focus:text-foreground dark:hover:bg-accent/70 dark:focus:bg-accent",
        "data-[state=checked]:border-station-border/65 data-[state=checked]:bg-station-surface/90 data-[state=checked]:text-foreground dark:data-[state=checked]:border-primary/45 dark:data-[state=checked]:bg-station-surface/95",
        "data-disabled:pointer-events-none data-disabled:opacity-50",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-md border border-border/75 bg-card/85 text-muted-foreground transition-colors group-data-[state=checked]/select-item:border-station-border/80 group-data-[state=checked]/select-item:bg-primary/15 group-data-[state=checked]/select-item:text-station dark:group-data-[state=checked]/select-item:border-primary/45 dark:group-data-[state=checked]/select-item:bg-primary/20 dark:group-data-[state=checked]/select-item:text-primary"
        >
          {icon}
        </span>
      )}
      <div id={contentId} className="min-w-0 flex-1">
        <span className="block truncate font-medium leading-tight">
          <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
        </span>
        {description && (
          <>
            {" "}
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
              {description}
            </span>
          </>
        )}
      </div>
      <span className="pointer-events-none absolute right-2.5 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="pointer-events-none size-4 text-station dark:text-primary" />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronUpIcon
      />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronDownIcon
      />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
