/**
 * P183 (owner) — the TRADE XP toast: a compact premium notification at the
 * BOTTOM of the screen that shows the exact XP awarded for a closed
 * profitable Prop trade ("Trade Closed — +125 XP"). Losing trades never
 * produce one (the server only returns xpAwarded for positive realized
 * profit). Decoupled from the shadcn toast system: a tiny event emitter +
 * one mounted <XpToaster /> keeps this independent, GPU-cheap and stackable.
 */
import { useEffect, useState } from "react";
import { Zap } from "lucide-react";

export interface XpToast {
  id: number;
  title: string;
  amount: number;
}

type Listener = (toasts: XpToast[]) => void;

let toasts: XpToast[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l([...toasts]);
}

/** Show the bottom-screen XP toast. Amount = the FINAL (multiplied) XP. */
export function showXpToast(amount: number, title = "Trade Closed"): void {
  const gained = Math.round(Number(amount) || 0);
  if (gained <= 0) return; // losing / zero-profit trades never show a reward
  const t: XpToast = { id: nextId++, title, amount: gained };
  toasts = [...toasts.slice(-2), t]; // stack max 3
  emit();
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    emit();
  }, 4800);
}

export function XpToaster() {
  const [items, setItems] = useState<XpToast[]>([]);
  useEffect(() => {
    listeners.add(setItems);
    return () => { listeners.delete(setItems); };
  }, []);
  if (items.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2" role="status" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className="animate-in fade-in slide-in-from-bottom-4 zoom-in-95 duration-300 flex items-center gap-2.5 rounded-full border border-primary/40 bg-card/80 px-4 py-2 shadow-[0_8px_32px_-8px_rgba(22,119,255,0.5)] backdrop-blur"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Zap className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold text-foreground">{t.title}</span>
          <span className="font-number text-sm font-black text-primary drop-shadow-[0_0_10px_hsl(var(--primary)/0.6)]">
            +{t.amount.toLocaleString()} XP
          </span>
        </div>
      ))}
    </div>
  );
}
