import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* P260 — flowing droplet pill group (the Market water-tab pattern, shared):
   a clear droplet SLIDES to the active item with a springy transform-only
   move (0.5s cubic-bezier(.34,1.4,.64,1)). Reduced motion: no transition. */
export function FlowGroup<T extends string>({ items, value, onChange, className, itemClassName }: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  itemClassName?: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [drop, setDrop] = useState<{ x: number; w: number } | null>(null);

  useEffect(() => {
    const el = refs.current[value];
    setDrop(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
  }, [value]);
  useEffect(() => {
    const on = () => {
      const el = refs.current[value];
      if (el) setDrop({ x: el.offsetLeft, w: el.offsetWidth });
    };
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [value]);

  return (
    /* P285 (owner) — the group's own pill background is now a thin, quiet
       wash (secondary/30 + hairline ring); containers that wrap it must NOT
       add a second filled plate on top of it (the Community Stats strip was
       double-filled, which read as one thick slab). */
    <div className={cn("relative inline-flex items-center gap-1 rounded-lg bg-secondary/30 p-1 ring-1 ring-inset ring-border/30", className)}>
      <span aria-hidden className="flow-droplet" style={drop ? { width: drop.w, transform: `translateX(${drop.x}px)` } : { opacity: 0 }} />
      {items.map((it) => (
        <button
          key={it.id}
          ref={(el) => { refs.current[it.id] = el; }}
          onClick={() => onChange(it.id)}
          className={cn(
            "relative z-[1] whitespace-nowrap px-3 py-1 text-xs font-medium transition-colors",
            value === it.id ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            itemClassName,
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
