import { useAuth } from "@/hooks/use-auth";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BadgeCheck, Gift, TreePine, UserRound, Users, X } from "lucide-react";
import {
  enterGiveaway,
  fetchGiveawayStatusAuthed,
  fetchGiveawayEntrants,
  invalidateGiveawayEntrants,
  markGiveawaySeen,
  type GiveawayEntrant,
  type GiveawayStatus,
} from "@/lib/giveaway";
import { cn } from "@/lib/utils";

/* P258 — CHRISTMAS GIVEAWAY modal: cinematic, premium, dark emerald + gold.
   Shows right after registration/login (before Daily Reward interactions) and
   via the persistent dashboard entry point. One entry per user (server
   enforced); the countdown reads the single server-provided absolute deadline
   every second and never goes negative. P298 — the overlay and the card
   carry explicit pointer-events-auto: a body-level pointer-events lock left
   behind by an abruptly-unmounting Radix dialog (the P298 root cause) is
   inherited by everything otherwise — the explicit value re-enables the
   popup subtree so X / Join stay clickable while the App-shell heal loop
   (300ms) restores the body.

   P310 — PARTICIPATION STATE MACHINE (owner spec): the modal accepts
   `status: GiveawayStatus | null` + `statusPhase` and renders
     loading → a lightweight skeleton + spinner INSIDE the visible shell —
               NEVER a Join button (an already-joined user can never be
               offered another entry, not even while the request is in
               flight);
     ready   → entered=true → "✓ You are participating"; entered=false →
               ENTER GIVEAWAY;
     error   → a clear English error + working Retry inside the shell.
   The shell itself is mounted by the host IMMEDIATELY on it-giveaway:open —
   the network wait happens inside the modal, not before it opens. Stale
   answers can never overwrite newer state (generation guard in lib). */

function useCountdown(deadlineMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, deadlineMs - now);
  const s = Math.floor(left / 1000);
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
    ended: deadlineMs > 0 && left <= 0,
  };
}

const PAD = (n: number) => String(n).padStart(2, "0");

/* P287 — "2h ago" style caption for the participants roster (pure display). */
function timeAgo(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function Tree({ lights = 22 }: { lights?: number }) {
  return (
    <svg viewBox="0 0 120 150" className="h-16 w-16" aria-hidden>
      <rect x="54" y="126" width="12" height="14" fill="#171512" />
      <path d="M60 6 L82 44 L38 44 Z" fill="#0e2620" />
      <path d="M60 30 L94 84 L26 84 Z" fill="#103127" />
      <path d="M60 58 L106 122 L14 122 Z" fill="#12392c" />
      <path d="M60 2 l3.5 7 7.5 .8 -5.5 5 1.5 7.5 -7 -4.5 -7 4.5 1.5 -7.5 -5.5 -5 7.5 -.8 Z" fill="#f5c86a" style={{ filter: "drop-shadow(0 0 6px rgba(245,200,106,0.9))" }} />
      {Array.from({ length: lights }, (_, i) => {
        const color = ["#f5c86a", "#ffe9b8", "#f2f2f2", "#34d399"][i % 4];
        const x = 28 + ((i * 37) % 64);
        const y = 40 + ((i * 53) % 84);
        return (
          <circle key={i} cx={x} cy={y} r={2.4} fill={color}
            style={{ filter: `drop-shadow(0 0 5px ${color})`, animation: `tl-twinkle ${(2.4 + (i % 5) * 0.9).toFixed(2)}s ease-in-out ${(i % 7) * 0.5}s infinite` }} />
        );
      })}
    </svg>
  );
}

export function GiveawayModal({ status, statusPhase = "ready", onRetry, onClose, embedded = false, onLogin }: {
  status: GiveawayStatus | null;
  statusPhase?: "loading" | "ready" | "error";
  onRetry?: () => void;
  onClose: () => void;
  embedded?: boolean;
  onLogin?: () => void;
}) {
  const { user } = useAuth();
  const cd = useCountdown(status?.deadlineMs ?? 0);
  const [entering, setEntering] = useState(false);
  const [entered, setEntered] = useState(status?.entered === true);
  const [err, setErr] = useState<string | null>(null);
  const ended = !!status && (status.ended || status.closed || cd.ended);
  /* P263 — username eligibility: the server validates it for every entry
     request; the modal mirrors it and rechecks every 6s while open so
     returning from the profile flow unlocks entry WITHOUT a logout. */
  const [uname, setUname] = useState<string | null>(status?.username ?? null);
  useEffect(() => { setEntered(status?.entered === true); setUname(status?.username ?? null); }, [status?.entered, status?.username]);
  useEffect(() => {
    if (!status || ended || status.username || (embedded && status.entered == null)) return;
    const id = window.setInterval(async () => {
      const fresh = await fetchGiveawayStatusAuthed();
      if (fresh?.username) setUname(fresh.username);
    }, 6000);
    return () => window.clearInterval(id);
  }, [status, ended, embedded]);
  const guest = embedded && !user && status?.entered == null;
  const entryUnknown = !guest && !!status && status.entered == null;
  const needsUsername = !guest && !!status && !ended && !entered && !uname;

  /* P287 — the participants roster: how many traders are in + who (handles
     only). Loads once the status is present (never fires during the loading
     skeleton) and refreshes right after a successful join, so the new
     participant sees themselves in the list immediately. */
  const [roster, setRoster] = useState<{ count: number; entrants: GiveawayEntrant[] } | null>(null);
  const hasStatus = status != null;
  useEffect(() => {
    if (!hasStatus) return;
    let on = true;
    void fetchGiveawayEntrants().then((r) => {
      if (on && r?.ok) setRoster({ count: r.count, entrants: r.entrants });
    });
    return () => { on = false; };
  }, [hasStatus]);
  const refreshRoster = () => {
    invalidateGiveawayEntrants();
    void fetchGiveawayEntrants().then((r) => { if (r?.ok) setRoster({ count: r.count, entrants: r.entrants }); });
  };

  useEffect(() => {
    if (embedded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, embedded]);

  const enter = async () => {
    if (entered || entering) return;
    if (!uname) { setErr("Set your InspireTrade username first."); return; }
    setEntering(true);
    setErr(null);
    const r = await enterGiveaway();
    setEntering(false);
    if (r.ok) {
      setEntered(true);
      markGiveawaySeen();
      refreshRoster(); // P287 — the roster now includes the new participant
      if (!embedded) window.setTimeout(onClose, 1800);
    } else {
      setErr(r.message || r.error || "Entry failed — try again.");
    }
  };

  const cells = useMemo(
    () => [
      { v: PAD(cd.days), l: "Days" },
      { v: PAD(cd.hours), l: "Hours" },
      { v: PAD(cd.minutes), l: "Minutes" },
      { v: PAD(cd.seconds), l: "Seconds" },
    ],
    [cd],
  );

  return (
    /* P318 — the old `flex items-center justify-center + overflow-y-auto`
       wrapper cut the card's TOP off on phones (a centered flex child taller
       than the viewport overflows above the scroll origin and can never be
       scrolled to). P320 (owner fix): the overlay is a FLEX scroll container
       and the card carries margin:auto — flex auto-margins center the card
       when it fits (desktop) and collapse to zero when it is taller (phones
       scroll top-to-bottom); safe-area insets respected. */
    <div className={embedded ? "energy-giveaway-content pointer-events-auto" : "pointer-events-auto fixed inset-0 z-[95] flex overflow-y-auto bg-black/80 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-md"} onClick={(e) => { if (!embedded && e.target === e.currentTarget) onClose(); }}>
      <motion.div
        initial={embedded ? false : { opacity: 0, y: 26, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 90, damping: 18 }}
        className="pointer-events-auto relative mx-auto my-auto w-full max-w-lg overflow-hidden rounded-3xl border border-emerald-500/30 bg-[#04110c] shadow-[0_40px_120px_rgba(0,0,0,0.8),0_0_80px_rgba(16,185,129,0.12)]"
      >
        {/* glow layers */}
        <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[120%] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{ background: "radial-gradient(circle at 18% 12%, rgba(245,200,106,0.10), transparent 42%), radial-gradient(circle at 85% 88%, rgba(16,185,129,0.14), transparent 46%)" }} />
        {/* very subtle snow */}
        {!ended && Array.from({ length: 10 }, (_, i) => (
          <span key={i} aria-hidden className="absolute h-1 w-1 rounded-full bg-white/20"
            style={{ left: `${(i * 89) % 100}%`, top: 0, animation: `tr-snow ${11 + (i % 4) * 3}s linear ${(i % 5) * 2}s infinite` }} />
        ))}

        {!embedded && <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/70 transition-colors hover:text-white">
          <X className="h-4 w-4" />
        </button>}

        <div className="relative z-[1] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/10 text-amber-300 shadow-[0_0_20px_rgba(245,200,106,0.25)]">
              <Gift className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-amber-300/90">Christmas Giveaway 2026</p>
              {status ? (
                <p className="font-sans text-xl font-semibold text-white">${status.poolUsd.toLocaleString()} in prop account balances</p>
              ) : (
                <p className="font-sans text-xl font-semibold text-white"><span className="inline-block h-6 w-44 animate-pulse rounded-md bg-white/10 align-middle" aria-hidden /></p>
              )}
            </div>
          </div>

          {!status ? (
            /* P310 — lightweight loading / error INSIDE the visible shell:
               the modal is open instantly; the data resolves here. The
               loading state can never stick (bounded fetch → error + Retry). */
            statusPhase === "error" ? (
              <div className="mt-6 rounded-2xl border border-red-400/30 bg-red-500/10 p-6 text-center">
                <p className="text-sm font-medium text-red-200" role="alert">Couldn't load your participation status.</p>
                <p className="mt-1 text-xs text-white/50">Check your connection and try again.</p>
                {onRetry && (
                  <button
                    onClick={onRetry}
                    className="mt-3 rounded-full border border-red-300/40 bg-red-400/10 px-6 py-2 text-sm font-semibold text-red-100 transition-colors hover:bg-red-400/20"
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center gap-3 py-6" role="status">
                <span className="h-7 w-7 animate-spin rounded-full border-2 border-emerald-300/30 border-t-emerald-300" />
                <p className="text-sm text-white/60">Loading giveaway details…</p>
                <div aria-hidden className="mt-1 w-full space-y-2">
                  <div className="h-12 animate-pulse rounded-2xl bg-white/[0.06]" />
                  <div className="h-12 animate-pulse rounded-2xl bg-white/[0.06]" />
                </div>
              </div>
            )
          ) : (
            <>
          {/* countdown */}
          {!ended && (
            <div className="mt-6 grid grid-cols-4 gap-2">
              {cells.map((c) => (
                <div key={c.l} className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] px-1 py-2.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <p className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">{c.v}</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/70">{c.l}</p>
                </div>
              ))}
            </div>
          )}
          {ended && (
            <div className="mt-6 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-center">
              <p className="font-sans text-lg font-semibold text-white">The event has ended</p>
              <p className="mt-1 text-sm text-white/60">Entries are closed. Winners were selected server-side and are being reviewed.</p>
            </div>
          )}

          {/* prizes */}
          <div className="mt-5 grid grid-cols-2 gap-2">
            {status.distribution.map((d) => (
              <div key={d.label} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <span className="text-sm font-semibold text-white">{d.label}</span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">×{d.count}</span>
              </div>
            ))}
          </div>
          {/* P287 — participants: live count + the latest handles. When
              someone presses Join they land in this list immediately (the
              roster refreshes right after a successful entry). */}
          <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-200/90">
                <Users className="h-4 w-4" />
                <p className="text-sm font-semibold">
                  {roster ? roster.count : status.entrantCount}{" "}
                  {((roster?.count ?? status.entrantCount) === 1) ? "trader is" : "traders are"} participating
                </p>
              </div>
              {entered && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">you are in</span>}
            </div>
            {roster && roster.entrants.length > 0 ? (
              <ul className="mt-3 max-h-[132px] space-y-1.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
                {roster.entrants.map((e, i) => (
                  <li key={`${e.username}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-mono font-semibold text-white/85">@{e.username || "trader"}</span>
                    <span className="shrink-0 text-[10px] text-white/40">{timeAgo(e.enteredAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-center text-[11px] text-white/45">
                {ended ? "The participant list is closed." : (roster?.count ?? status.entrantCount) > 0 ? "Participants are registered. Sign in to view the latest list." : "No participants yet — be the first to join."}
              </p>
            )}
            {roster && roster.count > roster.entrants.length && (
              <p className="mt-2 text-center text-[10px] text-white/35">showing the latest {roster.entrants.length} of {roster.count}</p>
            )}
          </div>

          <p className="mt-3 text-center text-xs text-white/50">{status.winners} winners · one entry per trader · winners drawn server-side after the deadline</p>

          {/* CTA — P310: participating shows the English confirmation; an
              unverifiable entry (auth hiccup server-side) is an explicit
              error + Retry, never a disabled join. */}
          {ended ? null : entered ? (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 py-3.5 font-semibold text-emerald-200">
              <BadgeCheck className="h-5 w-5" /> ✓ You are participating
            </div>
          ) : entryUnknown ? (
            <div className="mt-5 rounded-2xl border border-red-400/30 bg-red-500/10 p-4 text-center">
              <p className="text-sm font-medium text-red-200" role="alert">Couldn't verify your participation status.</p>
              {onRetry && (
                <button
                  onClick={onRetry}
                  className="mt-2 rounded-full border border-red-300/40 bg-red-400/10 px-5 py-1.5 text-xs font-semibold text-red-100 transition-colors hover:bg-red-400/20"
                >
                  Retry
                </button>
              )}
            </div>
          ) : (
            <button
              onClick={() => guest ? onLogin?.() : void enter()}
              disabled={entering || needsUsername}
              className={cn(
                "mt-5 w-full rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-emerald-400 py-3.5 font-sans text-base font-bold text-black shadow-[0_0_30px_rgba(245,200,106,0.35)] transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]",
                entering && "opacity-70",
                embedded && "energy-giveaway-join",
              )}
            >
              {guest ? "LOG IN TO JOIN GIVEAWAY" : entering ? "Entering…" : "ENTER GIVEAWAY"}
            </button>
          )}
          {/* P263 — mandatory username notice */}
          {needsUsername && (
            <div className="mt-4 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-center">
              <UserRound className="mx-auto h-6 w-6 text-amber-300" />
              <p className="mt-2 text-sm font-semibold text-amber-200">Almost there!</p>
              <p className="mt-1 text-xs leading-relaxed text-white/70">
                To participate in the Christmas Giveaway, you must first set your InspireTrade username.
              </p>
              <a href="/profile" className="mt-3 inline-flex items-center justify-center rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-black transition-transform hover:scale-[1.03]">
                Set Username
              </a>
            </div>
          )}
          {entered && uname && (
            <p className="mt-2 text-center text-[11px] text-emerald-300/80">Participating as <span className="font-mono font-semibold">@{uname}</span></p>
          )}
          {err && <p className="mt-3 text-center text-xs font-semibold text-red-400">{err}</p>}
            </>
          )}

          <div className="mt-5 flex items-center justify-center gap-2 text-white/40">
            <TreePine className="h-3.5 w-3.5" />
            <span className="text-[11px]">Happy holidays from the InspireTrade team</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
