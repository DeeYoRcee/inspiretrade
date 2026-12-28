/**
 * P271 — CHRISTMAS GIVEAWAY POPUP (Daily-Reward styled, owner spec).
 *
 * Shows on EVERY entry/reload for SIGNED-IN users only (mounts in the
 * authed shell — the first screen after login or opening the site while
 * logged in) — exactly once per visit (the instance survives SPA
 * navigation, so moving between pages never re-opens it; a reload
 * re-opens it). P287: the open now happens INSTANTLY — the last authed
 * status of the last 10 minutes is cached client-side, so the popup shows
 * right when the site opens (the Daily Reward timing) while the fresh
 * server values load underneath; a genuinely first-ever visit opens as
 * soon as the status lands. It keeps showing even for users who already
 * joined, and stops automatically when the giveaway end date passes or the
 * admin closes entries (both read from the REAL server config). Guests and
 * the public homepage / login / signup screens NEVER see it. When the
 * Daily Reward dialog is also due, the popup WAITS for it to close and
 * opens after — never stacked (owner spec P273).
 *
 * Behaviour contract:
 *  - close via X, Esc or a click outside;
 *  - never covers the login/signup card (guests: the popup lives on the
 *    homepage branch only — the moment the auth card opens it is unmounted),
 *    nor checkout/admin screens (route skip list);
 *  - "joined" is SERVER truth (one entry per account, transactionally
 *    enforced) — clicking again can never create a second entry;
 *  - while the status loads the Join button renders a loading state, never
 *    a premature "Join";
 *  - guests are routed to signup first and land back in the popup after
 *    their next load, where the server entry state shows.
 *
 * Design: dark green + gold, gift mark, light snow inside the popup.
 * Only transform/opacity animate; prefers-reduced-motion disables motion.
 * Mobile fits the screen without scrolling.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Gift, Ticket, X, PartyPopper } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  fetchGiveawayStatusAuthed,
  enterGiveaway,
  invalidateGiveawayStatus,
  invalidateGiveawayEntrants,
  readCachedGiveawayStatus,
  type GiveawayStatus,
} from "@/lib/giveaway";

/* routes where the popup must never auto-open (login/checkout/admin surfaces) */
const SKIP_PREFIXES = ["/auth", "/wallet", "/admin", "/premium"];

/* once per page load — StrictMode double-mounts and shell re-renders never
   re-trigger the auto-open; a reload creates a fresh module → opens again */
let openedThisLoad = false;

const DAY = 86_400_000, HOUR = 3_600_000, MIN = 60_000;

function countdownParts(msLeft: number) {
  const clamped = Math.max(0, msLeft);
  return {
    d: Math.floor(clamped / DAY),
    h: Math.floor((clamped % DAY) / HOUR),
    m: Math.floor((clamped % HOUR) / MIN),
    s: Math.floor((clamped % MIN) / 1000),
  };
}

/** the giveaway runs while entries are open per the SERVER config */
export function giveawayActive(s: GiveawayStatus | null): boolean {
  return !!s?.ok && !s.ended && !s.closed;
}

export function GiveawayPopup({ onViewGiveaway }: {
  /** opens the full Giveaway modal (the "View giveaway" link) */
  onViewGiveaway?: () => void;
}) {
  const [status, setStatus] = useState<GiveawayStatus | null>(() => {
    /* P287 — INSTANT OPEN: seed from this session's cached authed status so
       the popup appears right when the site opens (the Daily Reward timing),
       not seconds later when the serverless status call lands. The fresh
       fetch below swaps in the real values (and closes the popup if the
       event ended since the cache was written). `open` itself stays false —
       the auto-open effect below still owns WHEN it shows, so the
       one-after-another rule (never stacked over the Daily Reward dialog)
       keeps working even with a cached seed. */
    const cached = readCachedGiveawayStatus();
    return cached && giveawayActive(cached) ? cached : null;
  });
  const [statusReady, setStatusReady] = useState(() => {
    const cached = readCachedGiveawayStatus();
    return !!(cached && giveawayActive(cached));
  });
  const [open, setOpen] = useState(false);
  const [entering, setEntering] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [, navigate] = useLocation();

  /* one status call per load (shared 30s cache in lib) — refreshes the
     instantly-opened cached popup and updates the session cache */
  useEffect(() => {
    let on = true;
    void fetchGiveawayStatusAuthed().then((s) => {
      if (!on) return;
      if (s) setStatus(s);
      setStatusReady(true);
      /* the fresh truth overrules the cache: an event that ended/closed since
         the cached read closes the popup instead of showing stale data */
      if (s && !giveawayActive(s)) setOpen(false);
    });
    return () => { on = false; };
  }, []);

  /* auto-open ONCE per page load while the event is active — but NEVER on
     top of another dialog: if the Daily Reward popup (or any Radix dialog)
     is open, wait for it to close and only then show (one after another).
     openedThisLoad only limits the OPEN SIDE-EFFECT across mounts; a
     StrictMode remount RESTORES the open state instead of losing it. */
  const busyRef = useRef<{ t: ReturnType<typeof setInterval> | null; tries: number }>({ t: null, tries: 0 });
  useEffect(() => {
    const dialogBusy = () => !!document.querySelector('[role="dialog"][data-state="open"]');
    const cancelWait = () => { if (busyRef.current.t) { clearInterval(busyRef.current.t); busyRef.current.t = null; } };
    const doOpen = () => {
      if (openedThisLoad) { setOpen(true); return; }
      openedThisLoad = true;
      setOpen(true);
    };
    const tryOpen = () => {
      if (!statusReady || !status) return;
      if (!giveawayActive(status)) { cancelWait(); return; }
      if (SKIP_PREFIXES.some((p) => window.location.pathname.startsWith(p))) { cancelWait(); return; }
      if (window.location.hash === "#giveaway") { cancelWait(); return; } // already on the giveaway view
      if (dialogBusy()) {
        // Daily Reward (or another dialog) is showing — queue behind it
        if (busyRef.current.t) return;
        busyRef.current.tries = 0;
        busyRef.current.t = setInterval(() => {
          busyRef.current.tries += 1;
          if (!dialogBusy() && busyRef.current.tries < 120) { cancelWait(); doOpen(); }
          else if (busyRef.current.tries >= 120) cancelWait(); // ~60s stuck dialog → give up, never stack
        }, 500);
        return;
      }
      doOpen();
    };
    tryOpen();
    return cancelWait;
  }, [statusReady, status]);

  /* minute ticker for the countdown */
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  /* Esc closes (same contract as the Daily Reward dialog) */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const join = useCallback(async () => {
    if (entering) return;
    setEntering(true);
    setEntryError(null);
    const r = await enterGiveaway();
    setEntering(false);
    if (r.ok) {
      invalidateGiveawayStatus();
      invalidateGiveawayEntrants();
      /* P287 — the count comes back from the server's atomic increment: the
         "N traders already in" line updates the moment you join, and the
         roster fetch below picks up the new participant list. */
      setStatus((s) => (s ? { ...s, entered: true, entrantCount: r.entrantCount ?? (s.entrantCount || 0) + 1 } : s));
    } else if (r.error === "USERNAME_REQUIRED") {
      setEntryError(r.message || "Set your username first.");
    } else if (r.error === "EVENT_ENDED" || r.error === "ENTRIES_CLOSED") {
      setOpen(false);
    } else {
      setEntryError(r.message || "Could not join — try again.");
    }
  }, [entering]);

  const entered = status?.entered === true;
  const msLeft = (status?.deadlineMs ?? 0) - now;
  const cd = countdownParts(msLeft);
  const ended = !status || msLeft <= 0;

  const prizes = useMemo(() => status?.distribution ?? [], [status]);

  if (!open || !status) return null;

  return (
    <div
      className="fixed inset-0 z-[93] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-md"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
      role="dialog"
      aria-modal="true"
      aria-label="Christmas Giveaway"
    >
      <div className="gw-pop relative w-[calc(100%-16px)] max-w-[400px] overflow-hidden rounded-3xl border border-amber-500/25 bg-gradient-to-b from-[#0c1712] via-[#081008] to-[#050a07] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.85)]">
        {/* light snow — transform/opacity only, none under reduced motion */}
        <div className="gw-snow pointer-events-none absolute inset-0" aria-hidden>
          {Array.from({ length: 14 }).map((_, i) => (
            <span key={i} className="gw-flake" style={{
              left: `${(i * 67) % 100}%`,
              animationDelay: `${(i * 0.73) % 5}s`,
              animationDuration: `${5.5 + (i % 5) * 0.9}s`,
              width: i % 3 === 0 ? 5 : 3,
              height: i % 3 === 0 ? 5 : 3,
            }} />
          ))}
        </div>

        {/* header */}
        <div className="relative flex items-center gap-3 border-b border-amber-500/15 px-5 pb-4 pt-5">
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-amber-300/25 to-amber-500/10 ring-1 ring-amber-400/40">
            <Gift className="h-5 w-5 text-amber-300" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300/80">Merry Christmas</p>
            <h2 className="truncate text-lg font-bold text-white">Christmas Giveaway</h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* prizes — REAL server distribution */}
        <div className="relative px-5 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-white/45">
            {status.winners} winners · ${Math.round(status.poolUsd / 1000)}K in challenge accounts
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {prizes.map((p) => (
              <div key={p.size} className="flex items-center justify-between rounded-lg border border-emerald-500/15 bg-emerald-500/[0.07] px-2.5 py-1.5">
                <span className="font-number text-sm font-bold text-amber-200">${p.size >= 1000 ? `${Math.round(p.size / 1000)}K` : p.size}</span>
                <span className="text-[10px] font-medium text-white/55">×{p.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* countdown */}
        <div className="relative mt-3 px-5">
          <div className="flex items-center justify-center gap-1.5">
            {[["Days", cd.d], ["Hrs", cd.h], ["Min", cd.m], ["Sec", cd.s]].map(([label, v]) => (
              <div key={label as string} className="flex min-w-[52px] flex-col items-center rounded-lg border border-white/10 bg-black/40 px-2 py-1.5">
                <span className="font-number text-base font-bold tabular-nums text-white">{String(v).padStart(2, "0")}</span>
                <span className="text-[9px] uppercase tracking-wider text-white/40">{label}</span>
              </div>
            ))}
          </div>
          {giveawayActive(status) && (
            <p className="mt-1.5 text-center text-[10px] text-white/40">
              {status.entrantCount > 0
                ? `${status.entrantCount} trader${status.entrantCount === 1 ? "" : "s"} already in`
                : "Be the first to join"}
            </p>
          )}
        </div>

        {/* action */}
        <div className="relative px-5 pb-5 pt-3">
          {ended ? (
            <button disabled className="flex h-12 w-full items-center justify-center rounded-xl bg-white/10 text-sm font-semibold text-white/60">
              Giveaway ended
            </button>
          ) : entered ? (
            <div className="space-y-1.5">
              <button
                disabled
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-sm font-bold text-emerald-200"
              >
                <PartyPopper className="h-4 w-4" /> ✓ You are participating
              </button>
              <button
                onClick={() => { setOpen(false); onViewGiveaway?.(); }}
                className="mx-auto flex items-center gap-1 text-xs font-medium text-amber-300/90 underline-offset-2 transition-colors hover:text-amber-200 hover:underline"
              >
                <Ticket className="h-3.5 w-3.5" /> View giveaway
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <button
                onClick={() => void join()}
                disabled={!statusReady || entering}
                className={cn(
                  "flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 text-sm font-bold text-[#241a02] shadow-[0_8px_24px_-8px_rgba(245,158,11,0.6)] transition-transform duration-150",
                  !entering && "hover:scale-[1.02] active:scale-[0.98]",
                )}
              >
                {entering ? (
                  <><span className="h-4 w-4 animate-spin rounded-full border-2 border-[#241a02]/30 border-t-[#241a02]" /> Joining…</>
                ) : (
                  <>Join Giveaway</>
                )}
              </button>
            </div>
          )}
          {entryError && <p className="mt-1.5 text-center text-[11px] text-red-300">{entryError}</p>}
          {status.usernameRequired && !entered && (
            <button
              onClick={() => { setOpen(false); navigate("/profile"); }}
              className="mx-auto mt-1 block text-[11px] font-medium text-amber-300/90 underline-offset-2 hover:underline"
            >
              Set your username to join →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
