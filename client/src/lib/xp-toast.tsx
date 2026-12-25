/**
 * P183 (owner) — the TRADE XP notification ("Trade Closed — +125 XP").
 * Losing trades never produce one (the server only returns xpAwarded for
 * positive realized profit).
 * P206 (owner) — the XP award used to pop in its OWN bottom-pill shape, which
 * looked unlike every other notification. It now goes through the SAME
 * standard toast the news/trading alerts use (title + description), so the
 * on-screen notifications all share one consistent style.
 */
import { toast } from "@/hooks/use-toast";

/** Amount = the FINAL (multiplied) XP. Zero/negative never notifies. */
export function showXpToast(amount: number, title = "Trade Closed"): void {
  const gained = Math.round(Number(amount) || 0);
  if (gained <= 0) return; // losing / zero-profit trades never show a reward
  toast({ title, description: `+${gained.toLocaleString()} XP` });
}

/**
 * P183 kept the <XpToaster /> mount for stacking the custom pills; the
 * standard toaster already renders these, so the custom markup is gone.
 * Kept as a no-op export so the App-root mount keeps compiling.
 */
export function XpToaster(): null {
  return null;
}
