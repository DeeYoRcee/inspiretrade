import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"
import { motion, useReducedMotion } from "framer-motion"

import { cn } from "@/lib/utils"
import { MOTION_SPRING } from "@/lib/motion"

const Tabs = TabsPrimitive.Root

/**
 * P160 #2 — the active-tab indicator SLIDES between triggers instead of
 * teleporting. One absolutely-positioned pill follows whichever trigger has
 * `data-state="active"`: a MutationObserver tracks Radix's own state flips
 * (no extra re-render machinery), a ResizeObserver re-measures on layout
 * changes, and reduced-motion swaps the spring slide for an instant move.
 */
function TabIndicator() {
  const reduced = useReducedMotion() ?? false
  const listRef = React.useRef<HTMLDivElement | null>(null)
  const [box, setBox] = React.useState<{ x: number; w: number } | null>(null)

  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      const active = list.querySelector('[role="tab"][data-state="active"]') as HTMLElement | null
      if (!active) { setBox(null); return }
      setBox({ x: active.offsetLeft, w: active.offsetWidth })
    }
    measure()
    const mo = new MutationObserver(measure)
    mo.observe(list, { subtree: true, attributes: true, attributeFilter: ["data-state"] })
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    window.addEventListener("resize", measure)
    return () => { mo.disconnect(); ro.disconnect(); window.removeEventListener("resize", measure) }
  }, [])

  if (!box) return null
  return (
    <motion.span
      aria-hidden
      className="absolute inset-y-1 left-0 z-0 rounded-md bg-background shadow-sm"
      initial={false}
      animate={{ x: box.x, width: box.w }}
      transition={reduced ? { duration: 0 } : MOTION_SPRING}
      style={{ width: box.w }}
    />
  )
}

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "relative inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground",
      className
    )}
    {...props}
  >
    <TabIndicator />
    {props.children}
  </TabsPrimitive.List>
))
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      // P160 #2 — the active background/shadow moved INTO the sliding
      // indicator pill; triggers keep only the text emphasis.
      "relative z-10 inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground",
      className
    )}
    {...props}
  />
))
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className
    )}
    {...props}
  />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

export { Tabs, TabsList, TabsTrigger, TabsContent }
