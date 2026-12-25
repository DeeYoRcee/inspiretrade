/**
 * PHASE 99.4 — payout-approved announcement — P216 (owner) rework.
 *
 * When the owner approves a payout, the admin surface credits the site
 * balance exactly-once (creditPayoutOnce) AND writes the site notification
 * `notifications/{uid}/payout_{pid}_approve` (category "wallet") AND issues
 * the payout certificate. This component closes the last gap: the TRADER
 * sees the cinematic PAYOUT APPROVED experience — live while on the site or
 * on the next visit (offline users included) — with one-click PNG/PDF
 * download of the certificate and a link to the full page.
 *
 * P216 (owner) — two production bugs fixed here:
 *  1. the filter only accepted category "payout", but the admin writes
 *     "wallet" (P155 normalization keeps "wallet") — the modal NEVER fired.
 *     It now accepts both (the title check stays: only the approval rows
 *     start with "Payout approved").
 *  2. the copy now matches the owner's brief exactly: PAYOUT APPROVED! /
 *     Congratulations, Trader! / Your hard work has paid off. /
 *     PAYOUT APPROVED TO BALANCE / +$X.XX / Added to your InspireTrade
 *     Wallet. + gold particle celebration (framer-motion, the LevelUp
 *     idioms — no new dependency), reduced-motion users get the static card.
 *
 * Acknowledgement is server-side truth: the modal marks `certSeenAt`
 * (+readAt) on the notification itself, so it shows exactly ONCE per
 * approval across devices. Dismissed certificates stay reachable from the
 * bell, the payout history and /certificate/payout/:pid.
 */
import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useAuth } from "@/hooks/use-auth";
import { subscribeNotificationCenter, getNotifItems, type NotifItem } from "@/lib/notification-center";
import { ref as dbRef, update as dbUpdate } from "firebase/database";
import { db } from "@/lib/firebase";
import { Trophy, X, Award, FileDown, ImageIcon } from "lucide-react";

const GOLD = { backgroundImage: "linear-gradient(100deg,#d4af37 0%,#f9ec9f 45%,#f5e08a 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;

/** `payout_{pid}_approve` → pid (the admin writes the pid into the id). */
function pidOf(n: NotifItem): string | null {
  const m = /^payout_(.+?)_(approve|paid|rejected)$/.exec(n.id);
  return m ? m[1] : null;
}

/** The admin writes the credited amount into the title — server truth, the
 *  client never supplies the number for the celebration. */
function amountOf(n: NotifItem): number | null {
  const m = /\$([\d,]+(?:\.\d{1,2})?)/.exec(n.title || n.body || "");
  if (!m) return null;
  const n2 = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n2) && n2 > 0 ? n2 : null;
}

/** P216 — gold spark field: deterministic pseudo-random so SSR/strict-mode
 *  double renders agree; falls to the card's own height. */
function sparks(seed: number) {
  const arr: { x: number; delay: number; dur: number; size: number; drift: number; rot: number }[] = [];
  let s = seed;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 16; i++) {
    arr.push({
      x: Math.round(rnd() * 100),
      delay: Math.round(rnd() * 1200),
      dur: 2200 + Math.round(rnd() * 1600),
      size: 3 + Math.round(rnd() * 4),
      drift: Math.round((rnd() - 0.5) * 46),
      rot: Math.round(180 + rnd() * 480),
    });
  }
  return arr;
}

export function PayoutApprovedModal() {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const [, setTick] = useState(0);
  useEffect(() => subscribeNotificationCenter(() => setTick((x) => x + 1)), []);

  const pending: { notif: NotifItem; pid: string } | null = (() => {
    if (!user?.uid) return null;
    const items = getNotifItems(200).filter((n) =>
      // P216 (owner fix) — the approval notification is written with the
      // "wallet" category (P155 normalizes legacy "payout" → "wallet" too);
      // the old filter accepted ONLY "payout" so the celebration never fired.
      (n.category === "wallet" || n.category === "payout")
      && n.source === "synced"
      && String(n.title || "").startsWith("Payout approved")
      && (n as { certSeenAt?: number | null }).certSeenAt == null,
    );
    const newest = items.sort((a, b) => b.at - a.at)[0];
    const pid = newest ? pidOf(newest) : null;
    return newest && pid ? { notif: newest, pid } : null;
  })();

  const dismiss = async () => {
    if (!pending || !user?.uid) return;
    // server-side ack — the announcement never re-fires for THIS approval
    // (client localStorage is never the source of truth)
    try {
      await dbUpdate(dbRef(db, `notifications/${user.uid}/${pending.notif.id}`), { certSeenAt: Date.now(), readAt: Date.now() });
    } catch { /* best-effort — the modal is dismissable by navigation anyway */ }
  };

  const sparksArr = useMemo(() => sparks(pending ? pending.notif.at % 233279 || 7 : 7), [pending?.notif.at]);

  if (!pending) return null;
  const amount = amountOf(pending.notif);
  const certUrl = `/certificate/payout/${encodeURIComponent(pending.pid)}`;

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Payout approved">
      <motion.div
        initial={reduced ? false : { opacity: 0, scale: 0.88, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 20 }}
        className="relative w-full max-w-sm overflow-hidden rounded-2xl p-[2px]"
        style={{ background: "linear-gradient(120deg,#b8912c,#f3dd82 30%,#c9a53a 55%,#f9ec9f 80%,#b8912c)" }}
      >
        {/* P216 — gold spark celebration (skipped for reduced motion) */}
        {!reduced && (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {sparksArr.map((sp, i) => (
              <motion.span
                key={i}
                className="absolute top-0"
                style={{ left: `${sp.x}%`, width: sp.size, height: sp.size, borderRadius: 9999, background: "linear-gradient(180deg,#f9ec9f,#d4af37)", boxShadow: "0 0 6px 1px rgba(244,220,120,0.55)" }}
                initial={{ y: -14, x: 0, opacity: 0 }}
                animate={{ y: 320, x: sp.drift, opacity: [0, 1, 1, 0.85, 0], rotate: sp.rot }}
                transition={{ duration: sp.dur / 1000, delay: sp.delay / 1000, repeat: Infinity, ease: "linear" }}
              />
            ))}
          </div>
        )}
        <div className="relative rounded-[14px] px-6 py-7 text-center" style={{ background: "radial-gradient(120% 90% at 50% 0%,#141a22 0%,#0b0d10 70%)" }}>
          <button
            onClick={() => void dismiss()}
            className="absolute right-3 top-3 z-10 rounded-full border border-slate-700/70 p-1 text-slate-400 hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <motion.div
            className="mx-auto grid h-14 w-14 place-items-center rounded-full"
            style={{ background: "radial-gradient(60% 60% at 50% 40%,#f9ec9f,#b8912c)" }}
            initial={reduced ? false : { scale: 0.6, rotate: -8 }}
            animate={{ scale: [0.6, 1.12, 1], rotate: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
          >
            <Trophy className="h-7 w-7 text-[#0b0d10]" />
          </motion.div>
          {/* P216 (owner copy) */}
          <p className="mt-3 text-[9px] uppercase tracking-[0.35em] text-amber-200/70">InspireTrade</p>
          <h2 className="mt-1 font-serif text-2xl font-bold uppercase" style={GOLD}>Payout approved!</h2>
          <p className="mt-2 text-sm font-semibold text-slate-200">Congratulations, Trader!</p>
          <p className="mt-1 text-xs text-slate-400">Your hard work has paid off.</p>
          <div className="mx-auto mt-4 h-px w-40" style={{ background: "linear-gradient(90deg,transparent,#d4af37,transparent)" }} />
          <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-200/80">Payout approved to balance</p>
          <motion.p
            className="font-serif text-4xl font-extrabold"
            style={GOLD}
            initial={reduced ? false : { scale: 0.85, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.25, duration: 0.45, ease: "easeOut" }}
          >
            {amount != null ? `+$${amount.toFixed(2)}` : ""}
          </motion.p>
          <p className="mt-1 text-[11px] text-slate-400">Added to your InspireTrade Wallet.</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <a
              href={certUrl}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold text-black hover:brightness-110"
              style={{ background: "linear-gradient(100deg,#d4af37,#f5e08a)" }}
            >
              <Award className="h-3.5 w-3.5" /> Certificate
            </a>
            <button
              onClick={() => void dismiss()}
              className="inline-flex items-center justify-center rounded-lg border border-slate-600/70 py-2 text-xs font-bold text-slate-200 hover:border-slate-400/70"
            >
              Close
            </button>
          </div>
          <div className="mt-2 flex items-center justify-center gap-3 text-[11px]">
            <a href={`${certUrl}?dl=pdf`} className="inline-flex items-center gap-1 text-amber-200/90 underline-offset-2 hover:underline"><FileDown className="h-3 w-3" /> PDF</a>
            <span className="text-slate-600">·</span>
            <a href={`${certUrl}?dl=png`} className="inline-flex items-center gap-1 text-amber-200/90 underline-offset-2 hover:underline"><ImageIcon className="h-3 w-3" /> PNG</a>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
