/**
 * P219 (owner) — PROP TRADING PROFIT XP celebration toast.
 *
 * The server engine (grantXpOnce) writes `notifications/{uid}/xp_trade_profit_trade:{tradeId}`
 * ONLY after the XP was actually credited (inside the granted branch, the
 * amount is the REAL credited XP — VIP boost included, never a client number).
 * This component surfaces those records as a premium Level-Up-style toast:
 * big gold "+N XP", "You earned N XP from your prop trading profit.", gold
 * spark animation (the existing framer-motion, reduced-motion safe), fixed
 * top-right on desktop / top-center on mobile.
 *
 * Exactly once per grant, across devices: on dismiss the toast marks
 * `xpToastSeenAt` on the notification itself (server truth — localStorage is
 * never the source). Offline traders see it on the next login because the
 * record persists in RTDB and the arrival toast rides the synced stream too.
 * Simultaneous awards are separate notification ids — the notification-center
 * queue serves them one after another, none is lost.
 */
import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/use-auth";
import { subscribeNotificationCenter, getNotifItems, type NotifItem } from "@/lib/notification-center";
import { ref as dbRef, update as dbUpdate } from "firebase/database";
import { db } from "@/lib/firebase";
import { Zap, X } from "lucide-react";

const GOLD = { backgroundImage: "linear-gradient(100deg,#d4af37 0%,#f9ec9f 45%,#f5e08a 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;

/** `xp_trade_profit_trade:{tradeId}` → { xp, tradeId } from SERVER truth. */
function parseXpEarned(n: NotifItem): { xp: number; nid: string } | null {
  if (!String(n.id || "").startsWith("xp_trade_profit_")) return null;
  const m = /\+(\d[\d,]*)\s*XP/.exec(n.title || "");
  if (!m) return null;
  const xp = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(xp) && xp > 0 ? { xp, nid: n.id } : null;
}

/** deterministic gold sparks (same idiom as the payout celebration). */
function sparks(seed: number) {
  const arr: { x: number; delay: number; dur: number; drift: number }[] = [];
  let s = seed || 17;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 10; i++) {
    arr.push({ x: Math.round(rnd() * 100), delay: Math.round(rnd() * 900), dur: 1800 + Math.round(rnd() * 1200), drift: Math.round((rnd() - 0.5) * 30) });
  }
  return arr;
}

export function ProfitXpToast() {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const [, setTick] = useState(0);
  useEffect(() => subscribeNotificationCenter(() => setTick((x) => x + 1)), []);

  const pending: { xp: number; nid: string } | null = (() => {
    if (!user?.uid) return null;
    const items = getNotifItems(200)
      .map(parseXpEarned)
      .filter((v): v is { xp: number; nid: string } => !!v);
    if (!items.length) return null;
    const byId = new Map(getNotifItems(200).filter((n) => String(n.id).startsWith("xp_trade_profit_")).map((n) => [n.id, n]));
    const unseen = items.filter((v) => (byId.get(v.nid) as { xpToastSeenAt?: number | null } | undefined)?.xpToastSeenAt == null);
    return unseen[0] || null;
  })();

  const ack = async () => {
    if (!pending || !user?.uid) return;
    try {
      await dbUpdate(dbRef(db, `notifications/${user.uid}/${pending.nid}`), { xpToastSeenAt: Date.now() });
    } catch { /* best-effort — a failed ack simply lets the toast show again */ }
  };

  // auto-dismiss: the celebration must not linger over the terminal
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => { void ack(); }, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending?.nid]);

  const sparksArr = useMemo(() => sparks(pending ? pending.xp % 233279 || 7 : 7), [pending?.nid]);

  if (!pending) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 top-16 z-[130] flex justify-center sm:inset-x-auto sm:right-5 sm:top-20 sm:justify-end">
      <AnimatePresence>
        <motion.div
          key={pending.nid}
          initial={reduced ? false : { opacity: 0, y: -16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="pointer-events-auto relative w-full max-w-[360px] overflow-hidden rounded-2xl p-[2px]"
          style={{ background: "linear-gradient(120deg,#b8912c,#f3dd82 30%,#c9a53a 55%,#f9ec9f 80%,#b8912c)" }}
          role="status"
          aria-label={`+${pending.xp} XP earned`}
        >
          {!reduced && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              {sparksArr.map((sp, i) => (
                <motion.span
                  key={i}
                  className="absolute top-0"
                  style={{ left: `${sp.x}%`, width: 4, height: 4, borderRadius: 9999, background: "linear-gradient(180deg,#f9ec9f,#d4af37)", boxShadow: "0 0 6px 1px rgba(244,220,120,0.55)" }}
                  initial={{ y: -8, x: 0, opacity: 0 }}
                  animate={{ y: 120, x: sp.drift, opacity: [0, 1, 1, 0.8, 0], rotate: 360 }}
                  transition={{ duration: sp.dur / 1000, delay: sp.delay / 1000, repeat: Infinity, ease: "linear" }}
                />
              ))}
            </div>
          )}
          <div className="relative rounded-[14px] px-5 py-4" style={{ background: "radial-gradient(120% 90% at 50% 0%,#141a22 0%,#0b0d10 70%)" }}>
            <button
              onClick={() => void ack()}
              className="absolute right-2.5 top-2.5 rounded-full border border-slate-700/70 p-1 text-slate-400 hover:text-foreground"
              aria-label="Dismiss"
            >
              <X className="h-3 w-3" />
            </button>
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "radial-gradient(60% 60% at 50% 40%,#f9ec9f,#b8912c)" }}>
                <Zap className="h-5 w-5 text-[#0b0d10]" />
              </div>
              <div className="min-w-0">
                <p className="font-serif text-3xl font-extrabold leading-none" style={GOLD}>+{pending.xp} XP</p>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-200/80">Earned!</p>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-slate-300">
              You earned <span className="font-bold text-amber-200">{pending.xp} XP</span> from your prop trading profit.
            </p>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
