import { useAuth } from "@/hooks/use-auth";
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
 * Behaviour contract (UNCHANGED in P296 — visuals only):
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
 * P296 (owner) — SNOW GLOBE CHRISTMAS redesign: the panel is ~1.45x larger
 * (max-w 580px), a wide cinematic glassmorphism sheet with silver hairline
 * borders and diagonal glass reflections. LEFT: a large 3D snow globe —
 * illuminated Christmas tree (twinkling lights + glowing star), falling
 * snow inside the glass, elegant black gift boxes with emerald-green
 * ribbons, a soft InspireTrade green glow behind the tree, snow piled at
 * the globe base and along the panel's bottom edge. RIGHT: all giveaway
 * information in a clean premium column (brand eyebrow, santa-hat title,
 * prize chips, countdown, participants, join CTA). Only transform/opacity
 * animate; prefers-reduced-motion disables motion; the root and card carry
 * explicit pointer-events-auto so a stuck body-level pointer-events lock
 * (P298 root cause) can never make the popup unclickable.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { PartyPopper, Sparkles, Ticket, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  fetchGiveawayStatusAuthed,
  enterGiveaway,
  invalidateGiveawayStatus,
  invalidateGiveawayEntrants,
  isLatestStatusFetch,
  readCachedGiveawayStatus,
  type GiveawayStatus,
} from "@/lib/giveaway";

/* routes where the popup must never auto-open (login/checkout/admin surfaces) */
const SKIP_PREFIXES = ["/auth", "/wallet", "/admin", "/premium"];

/* once per page load — StrictMode double-mounts and shell re-renders never
   re-trigger the auto-open; a reload creates a fresh module → opens again */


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

/* P296 — mini santa hat riding the title (inline SVG, no assets) */
function SantaHat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 40" className={className} aria-hidden focusable="false">
      <path d="M8 30 C10 14, 26 4, 40 6 C34 10, 32 16, 31 30 Z" fill="#dc2626" />
      <path d="M12 28 C14 17, 26 9, 37 9 C33 13, 31 18, 30 28 Z" fill="#ef4444" opacity="0.55" />
      <rect x="5" y="28" width="31" height="7" rx="3.5" fill="#f8fafc" />
      <circle cx="40" cy="8" r="5" fill="#f8fafc" />
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * P296 — THE SNOW GLOBE (one inline SVG, no assets).
 * Glass sphere with silver rim + reflections; inside (clipped): deep
 * emerald glow, a lit Christmas tree (twinkling lights, glowing star),
 * black gift boxes with emerald ribbons, snow ground; snow falls INSIDE
 * the glass (gw-globe-flake, transform-only); snow accumulates where the
 * globe meets the pedestal and around it.
 * ------------------------------------------------------------------------- */
const GLOBE_FLAKES = Array.from({ length: 14 }, (_, i) => ({
  x: 34 + ((i * 53) % 182),
  y0: 28 + ((i * 37) % 120),
  r: i % 3 === 0 ? 2.6 : 1.6,
  dur: 6 + (i % 4) * 1.9,
  delay: (i * 0.83) % 6,
}));

function SnowGlobe() {
  return (
    <svg viewBox="0 0 250 310" className="h-full w-full" aria-hidden focusable="false">
      <defs>
        <radialGradient id="gwgl-glass" cx="0.38" cy="0.28" r="0.9">
          <stop offset="0" stopColor="#123128" />
          <stop offset="0.55" stopColor="#081a14" />
          <stop offset="1" stopColor="#03100b" />
        </radialGradient>
        <radialGradient id="gwgl-glow" cx="0.5" cy="0.52" r="0.5">
          <stop offset="0" stopColor="#f5c86a" stopOpacity="0.34" />
          <stop offset="0.55" stopColor="#10b981" stopOpacity="0.14" />
          <stop offset="1" stopColor="#10b981" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="gwgl-star" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fde68a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="gwgl-snow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#dbeafe" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="gwgl-bronze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b98b4d" />
          <stop offset="0.35" stopColor="#6d4a28" />
          <stop offset="1" stopColor="#291d14" />
        </linearGradient>
        <linearGradient id="gwgl-ribbon" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9b6a22" />
          <stop offset="0.5" stopColor="#ffe39a" />
          <stop offset="1" stopColor="#b47b2f" />
        </linearGradient>
        <clipPath id="gwgl-clip">
          <circle cx="125" cy="122" r="100" />
        </clipPath>
      </defs>

      {/* pedestal — solid dark base, gold-trimmed */}
      <path d="M62 240 L188 240 L198 288 L52 288 Z" fill="url(#gwgl-bronze)" stroke="rgba(255,220,145,0.62)" strokeWidth="1.4" />
      <rect x="68" y="234" width="114" height="9" rx="4.5" fill="#c0904d" stroke="rgba(255,230,165,0.8)" strokeWidth="1.2" />
      {/* neck under the globe so the sphere visibly SITS on the base */}
      <ellipse cx="125" cy="231" rx="42" ry="8" fill="#0b1411" />
      <line x1="64" y1="266" x2="186" y2="266" stroke="rgba(255,224,157,0.5)" strokeWidth="1" />
      <rect x="88" y="252" width="74" height="20" rx="4" fill="#4a321d" stroke="#e6bc70" strokeWidth="1" />
      <text x="125" y="265" textAnchor="middle" fontSize="7" fontWeight="800" letterSpacing="1.2" fill="#ffe8ad">INSPIRETRADE</text>

      {/* snow accumulated around the globe base */}
      <ellipse cx="125" cy="236" rx="62" ry="9" fill="url(#gwgl-snow)" opacity="0.9" />
      <ellipse cx="60" cy="243" rx="24" ry="7" fill="url(#gwgl-snow)" opacity="0.7" />
      <ellipse cx="190" cy="243" rx="24" ry="7" fill="url(#gwgl-snow)" opacity="0.7" />

      {/* glass sphere */}
      <circle cx="125" cy="122" r="104" fill="url(#gwgl-glass)" />
      <g clipPath="url(#gwgl-clip)">
        {/* inner glow behind the scene */}
        <circle cx="125" cy="132" r="88" fill="url(#gwgl-glow)" />

        {/* tree */}
        <g>
          <circle cx="125" cy="50" r="18" fill="url(#gwgl-star)" />
          <path d="M125 24 l3.5 7 7.5 .8 -5.5 5 1.5 7.5 -7 -4.5 -7 4.5 1.5 -7.5 -5.5 -5 7.5 -.8 Z" fill="#f5c86a" style={{ filter: "drop-shadow(0 0 7px rgba(245,200,106,0.95))" }} />
          <rect x="118" y="180" width="14" height="16" fill="#171512" />
          <path d="M125 44 L158 96 L92 96 Z" fill="#0e2620" />
          <path d="M125 72 L170 134 L80 134 Z" fill="#103127" />
          <path d="M125 104 L186 182 L64 182 Z" fill="#12392c" />
          {Array.from({ length: 26 }, (_, i) => {
            const color = ["#f5c86a", "#ffe9b8", "#f2f2f2", "#34d399"][i % 4];
            const x = 90 + ((i * 33) % 70);
            const y = 60 + ((i * 43) % 112);
            return (
              <circle key={i} cx={x} cy={y} r={2.6} fill={color}
                style={{ filter: `drop-shadow(0 0 6px ${color})`, animation: `tl-twinkle ${(2.4 + (i % 5) * 0.9).toFixed(2)}s ease-in-out ${(i % 7) * 0.5}s infinite` }} />
            );
          })}
        </g>

        {/* emerald gift boxes with gold ribbons */}
        <g>
          <rect x="46" y="160" width="40" height="30" rx="2" fill="#0b4535" stroke="rgba(255,218,137,0.7)" strokeWidth="1.2" />
          <rect x="62" y="160" width="8" height="30" fill="url(#gwgl-ribbon)" />
          <rect x="46" y="172" width="40" height="6" fill="url(#gwgl-ribbon)" />
          <path d="M66 159 C55 148 52 153 60 160 M66 159 C76 148 80 153 71 160" fill="none" stroke="#ffe39a" strokeWidth="2.5" />
          <rect x="152" y="164" width="52" height="26" rx="2" fill="#0b4535" stroke="rgba(255,218,137,0.7)" strokeWidth="1.2" />
          <rect x="173" y="164" width="8" height="26" fill="url(#gwgl-ribbon)" />
          <rect x="152" y="173" width="52" height="6" fill="url(#gwgl-ribbon)" />
          <path d="M177 163 C165 152 163 157 171 164 M177 163 C188 152 192 157 183 164" fill="none" stroke="#ffe39a" strokeWidth="2.5" />
        </g>

        {/* snow ground inside the globe */}
        <ellipse cx="125" cy="206" rx="112" ry="30" fill="url(#gwgl-snow)" opacity="0.92" />
        <ellipse cx="70" cy="200" rx="34" ry="10" fill="#ffffff" opacity="0.55" />
        <ellipse cx="182" cy="202" rx="30" ry="9" fill="#ffffff" opacity="0.5" />

        {/* falling snow INSIDE the glass — transform/opacity only */}
        {GLOBE_FLAKES.map((f, i) => (
          <circle
            key={i}
            className="gw-globe-flake"
            cx={f.x}
            cy={f.y0}
            r={f.r}
            fill="rgba(255,255,255,0.85)"
            style={{ animation: `gw-globe-snow ${f.dur}s linear ${f.delay}s infinite` }}
          />
        ))}

        {/* inner reflections */}
        <path d="M52 78 C 62 52, 88 34, 118 30" fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth="6" strokeLinecap="round" />
        <path d="M60 96 C 66 80, 78 66, 94 56" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="176" cy="56" rx="14" ry="7" transform="rotate(28 176 56)" fill="rgba(255,255,255,0.2)" />
      </g>

      {/* golden ribbon tails and starbursts around the globe */}
      <path d="M16 268 C52 250 63 286 99 276 C128 268 147 249 182 267 C201 277 215 278 235 267" fill="none" stroke="url(#gwgl-ribbon)" strokeWidth="5" strokeLinecap="round" />
      <path d="M18 274 C52 259 65 294 101 283" fill="none" stroke="rgba(255,229,164,0.75)" strokeWidth="1.4" strokeLinecap="round" />
      <g fill="#ffe39a" className="gw-gold-star">
        <path d="M27 116 l2.5 7 7 2.5 -7 2.5 -2.5 7 -2.5-7 -7-2.5 7-2.5z" />
        <path d="M219 92 l2 5.5 5.5 2 -5.5 2 -2 5.5 -2-5.5 -5.5-2 5.5-2z" />
        <path d="M210 210 l1.8 4.5 4.5 1.8 -4.5 1.8 -1.8 4.5 -1.8-4.5 -4.5-1.8 4.5-1.8z" />
        <path d="M43 202 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6-4 -4-1.6 4-1.6z" />
      </g>

      {/* gold rim + glass edge */}
      <circle cx="125" cy="122" r="104" fill="none" stroke="rgba(255,226,160,0.78)" strokeWidth="1.8" />
      <circle cx="125" cy="122" r="107" fill="none" stroke="rgba(245,200,106,0.3)" strokeWidth="2.4" />
    </svg>
  );
}

export function GiveawayPopup({ onViewGiveaway }: {
  /** opens the full Giveaway modal (the "View giveaway" link) */
  onViewGiveaway?: () => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<GiveawayStatus | null>(() => {
    /* P287 — INSTANT OPEN: seed from this session's cached authed status so
       the popup appears right when the site opens (the Daily Reward timing),
       not seconds later when the serverless status call lands. The fresh
       fetch below swaps in the real values. `open` itself stays false —
       the auto-open effect below still owns WHEN it shows, so the
       one-after-another rule (never stacked over the Daily Reward dialog)
       keeps working even with a cached seed. The cache is UID-SCOPED (P310:
       a previous account's participation can never seed another user's
       popup), so a cached entered=true is a genuine prior server truth for
       THIS user and may safely render "✓ You are participating" instantly. */
    const cached = readCachedGiveawayStatus();
    return cached && giveawayActive(cached) ? cached : null;
  });
  /* P310 — the participation state machine (owner spec):
     loading → a lightweight spinner, NEVER a Join button (an already-joined
               user can never be offered another entry, not even briefly);
     ready   → server truth for THIS uid: entered=true → "✓ You are
               participating"; entered=false → Join Giveaway;
     error   → a clear English error with a WORKING Retry button.
     There is no permanent loading: every fetch is timeout-bounded and every
     failure lands in the error state. No background polling — the fresh
     values arrive with the popup open, and `it-giveaway:changed` (a join
     from any surface) plus the explicit Retry are the only refresh
     triggers, so opening/closing never fires duplicate requests. */
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [open, setOpen] = useState(false);
  const shownForVisit = useRef(false);
  const [entering, setEntering] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [, navigate] = useLocation();

  /* P310 — sequence-guarded status loader: only the LATEST load may paint
     state, and a null answer is an error only when the lib's generation
     guard confirms this fetch was not superseded by a newer one. */
  const statusSeq = useRef(0);
  const loadStatus = useCallback((force: boolean) => {
    const seq = ++statusSeq.current;
    const p = fetchGiveawayStatusAuthed(force);
    void p.then((s) => {
      if (seq !== statusSeq.current) return; // a newer load owns the state
      if (s) { setStatus(s); setPhase("ready"); }
      else if (isLatestStatusFetch(p)) setPhase("error");
      /* else: superseded by a newer fetch — that fetch owns the state */
    });
  }, []);
  useEffect(() => {
    if (authLoading) return;
    /* a uid switch resets to loading so the PREVIOUS account's participation
       can never be offered to the new one while the fresh fetch runs */
    setPhase("loading");
    loadStatus(false);
    const onChanged = () => loadStatus(false);
    window.addEventListener("it-giveaway:changed", onChanged);
    return () => { statusSeq.current += 1; window.removeEventListener("it-giveaway:changed", onChanged); };
  }, [authLoading, user?.uid, loadStatus]);

  /* auto-open ONCE per page load while the event is active — but NEVER on
     top of another dialog: if the Daily Reward popup (or any Radix dialog)
     is open, wait for it to close and only then show (one after another).
     openedThisLoad only limits the OPEN SIDE-EFFECT across mounts; a
     StrictMode remount RESTORES the open state instead of losing it. */
  const busyRef = useRef<{ t: ReturnType<typeof setInterval> | null; tries: number }>({ t: null, tries: 0 });
  useEffect(() => {
    const dialogBusy = () => !!document.querySelector('[role="dialog"][data-state="open"]');
    const cancelWait = () => { if (busyRef.current.t) { clearInterval(busyRef.current.t); busyRef.current.t = null; } };
    /* dev-only visual-harness aid (?popup=1 on the gw harness) — stripped
       from production bundles by import.meta.env.DEV; the popup opens
       without a signed-in user so the mobile layout can be screenshot-
       verified in the harness. */
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("popup")) {
      setOpen(true);
      return cancelWait;
    }
    const doOpen = () => {
      if (shownForVisit.current) return;
      shownForVisit.current = true;
      setOpen(true);
    };
    const tryOpen = () => {
      if (authLoading || !user || shownForVisit.current) return;
      if (SKIP_PREFIXES.some((p) => window.location.pathname.startsWith(p))) { cancelWait(); return; }
      if (dialogBusy()) {
        // Daily Reward (or another dialog) is showing — queue behind it
        if (busyRef.current.t) return;
        busyRef.current.tries = 0;
        busyRef.current.t = setInterval(() => {
          busyRef.current.tries += 1;
          if (!dialogBusy()) { cancelWait(); doOpen(); }
          // Keep waiting while another dialog is open; never stack or silently abandon the visit popup.
        }, 500);
        return;
      }
      doOpen();
    };
    tryOpen();
    return cancelWait;
  }, [authLoading, user?.uid]);

  /* second ticker for the countdown */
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
         "N traders already in" line updates the moment you join. P310 — the
         state machine moves to ready/participating locally; the server truth
         arrives with the `it-giveaway:changed` refresh (single request). */
      setStatus((s) => (s ? { ...s, entered: true, entrantCount: r.entrantCount ?? (s.entrantCount || 0) + 1 } : s));
      setPhase("ready");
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
  const ended = !status || status.ended || status.closed || msLeft <= 0;
  /* P310 — Join renders ONLY after the server answered entered=false for the
     current uid; a cached entered=true is a prior server truth and shows the
     confirmation instantly; everything else is loading or error. */
  const statusReady = !!status && status.entered != null;
  const canJoin = phase === "ready" && status?.entered === false;
  const statusError = phase === "error";

  const prizes = useMemo(() => status?.distribution ?? [], [status]);
  const poolFull = status ? status.poolUsd.toLocaleString("en-US") : "";

  if (!open) return null;
  /* P310 — no status yet → a compact shell card in the loading or ERROR
     state. The loading card can never stick: the fetch is timeout-bounded
     (15s) and every failure flips this to the English error + Retry. */
  if (!status) return (
    /* P320 (owner fix) — the overlay is a FLEX scroll container and the card
       carries margin:auto: flex auto-margins center the card on BOTH axes
       when it fits (desktop) and collapse to zero when it is taller than
       the viewport, so the card starts at the top and scrolls — the old
       non-flex wrapper left `my-auto` a no-op and glued the card to the
       top edge on desktop. */
    <div className="pointer-events-auto fixed inset-0 z-[93] flex overflow-y-auto bg-black/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Christmas Giveaway">
      <div className="relative mx-auto my-auto w-full max-w-md rounded-3xl border border-emerald-400/30 bg-[#08130f] p-8 text-center text-white">
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute right-4 top-3 p-2 text-white/60 transition-colors hover:text-white">×</button>
        <h2 className="text-xl font-semibold">Christmas Giveaway</h2>
        {statusError ? (
          <>
            <p className="mt-4 text-sm text-white/70" role="alert">Couldn't load your participation status.</p>
            <button
              type="button"
              onClick={() => { setPhase("loading"); loadStatus(true); }}
              className="mt-5 rounded-full border border-emerald-300/40 bg-emerald-500/10 px-6 py-2 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20"
            >
              Retry
            </button>
          </>
        ) : (
          <div className="mt-6 flex flex-col items-center gap-3" role="status">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-300/30 border-t-emerald-300" />
            <p className="text-sm text-white/60">Loading the giveaway…</p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    /* P318 (owner) — MOBILE-FIXED: the old `flex items-center justify-center
       + overflow-y-auto` wrapper cut the TOP of the card off on phones (a
       centered flex child taller than the viewport overflows above the
       scroll origin and can never be scrolled to). P320 (owner fix): the
       wrapper is a FLEX scroll container and the card carries margin:auto —
       flex auto-margins center the card when it fits AND collapse to zero
       when it is taller, so phones scroll top-to-bottom while desktop gets
       true vertical centering (the interim non-flex wrapper glued the card
       to the top edge on desktop). Safe-area insets respected; the card's
       compact mobile sizes keep the whole giveaway readable on small
       screens. */
    <div
      className="pointer-events-auto fixed inset-0 z-[93] flex overflow-y-auto bg-black/80 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-md"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
      role="dialog"
      aria-modal="true"
      aria-label="Christmas Giveaway"
    >
      <div className="gw-pop relative mx-auto my-auto w-full max-w-[680px] overflow-hidden rounded-[30px] border border-amber-200/25 bg-gradient-to-b from-[#102019] via-[#08130f] to-[#04080a] shadow-[0_40px_120px_-20px_rgba(0,0,0,0.9),0_0_90px_rgba(245,200,106,0.12),inset_0_1px_0_rgba(255,255,255,0.12)]">
        {/* green neon glows behind the glass */}
        <div aria-hidden className="pointer-events-none absolute -top-28 left-1/2 h-64 w-[130%] -translate-x-1/2 rounded-full bg-amber-300/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-70"
          style={{ background: "radial-gradient(circle at 14% 18%, rgba(16,185,129,0.15), transparent 44%), radial-gradient(circle at 88% 84%, rgba(245,200,106,0.12), transparent 46%)" }} />
        {/* diagonal glass reflections */}
        <div aria-hidden className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(115deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.02) 16%, transparent 26%, transparent 58%, rgba(255,255,255,0.05) 74%, transparent 88%)" }} />

        {/* light snow across the panel — transform/opacity only */}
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

        {/* snow accumulated along the panel's bottom edge — a low, soft drift
            that just peeks over the corner (P296.1: the first pass piled up
            opaque blobs that read as clouds) */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-7">
          <span className="absolute -bottom-5 left-[10%] h-7 w-36 rounded-[100%] bg-white/55 blur-[5px]" />
          <span className="absolute -bottom-6 left-[38%] h-8 w-52 rounded-[100%] bg-white/45 blur-[7px]" />
          <span className="absolute -bottom-5 right-[8%] h-7 w-40 rounded-[100%] bg-white/50 blur-[5px]" />
        </div>

        <button
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative grid sm:grid-cols-[260px_minmax(0,1fr)]">
          {/* LEFT — the snow globe */}
          <div className="relative hidden px-4 pb-2 pt-4 sm:block">
            <div className="h-[320px] w-full drop-shadow-[0_18px_30px_rgba(0,0,0,0.55)]">
              <SnowGlobe />
            </div>
          </div>
          {/* phones: a compact globe above the info */}
          <div className="relative mx-auto h-[118px] w-[100px] sm:hidden">
            <SnowGlobe />
          </div>

          {/* RIGHT — the giveaway information */}
          <div className="relative min-w-0 px-4 pb-5 pt-4 sm:px-6 sm:pb-7 sm:pt-7">
            <p className="flex items-center gap-1.5 whitespace-nowrap text-[9px] font-bold uppercase tracking-[0.16em] text-emerald-200/85 sm:text-[10px] sm:tracking-[0.2em]">
              <Sparkles className="h-3 w-3 shrink-0 text-amber-300" />
              <span>INSPIRETRADE</span>
              <span className="text-amber-300/80">•</span>
              <span>MERRY CHRISTMAS</span>
            </p>
            <h2 className="relative mt-2 inline-block whitespace-nowrap bg-gradient-to-r from-[#fff4c8] via-[#efc66d] to-[#fff8df] bg-clip-text pl-1 text-[23px] font-black leading-tight text-transparent sm:text-[31px]">
              Christmas Giveaway
              <SantaHat className="absolute -left-1 -top-2 h-7 w-7 -rotate-[12deg] drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]" />
            </h2>
            <p className="mt-2 font-number text-[20px] font-extrabold leading-none text-emerald-300 sm:text-2xl">
              ${poolFull}
              <span className="ml-1.5 align-middle text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200 sm:text-xs">in prop accounts</span>
            </p>
            <p className="mt-1.5 text-xs text-white/55">Your next trading challenge could be on us.</p>

            {/* prizes — REAL server distribution */}
            <div className="mt-4 grid grid-cols-2 gap-1.5">
              {prizes.map((p) => (
                <div key={p.size} className="flex items-center justify-between rounded-xl border border-amber-200/20 bg-white/[0.045] px-3 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] sm:py-2">
                  <span className="font-number text-sm font-bold text-white">${p.size >= 1000 ? `${Math.round(p.size / 1000)}K` : p.size}</span>
                  <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">×{p.count}</span>
                </div>
              ))}
            </div>

            {/* countdown */}
            <div className="mt-3.5 flex items-center justify-center gap-1.5">
              {[["Days", cd.d], ["Hrs", cd.h], ["Min", cd.m], ["Sec", cd.s]].map(([label, v], i) => (
                <Fragment key={label as string}>
                  <div className="flex min-w-[46px] flex-col items-center rounded-xl border border-white/15 bg-black/40 px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:min-w-[56px] sm:py-2">
                    <span className="font-number text-lg font-bold tabular-nums text-white">{String(v).padStart(2, "0")}</span>
                    <span className="text-[9px] uppercase tracking-wider text-white/40">{label}</span>
                  </div>
                  {i < 3 && <span aria-hidden className="font-number text-xl font-bold text-amber-300/90">:</span>}
                </Fragment>
              ))}
            </div>
            {giveawayActive(status) && (
              <div className="mt-2 flex items-center justify-center gap-2">
                {status.entrantCount > 0 && (
                  <div className="flex -space-x-2" aria-hidden>
                    {Array.from({ length: Math.min(3, status.entrantCount) }, (_, i) => (
                      <span key={i} className="flex h-5 w-5 items-center justify-center rounded-full border border-[#0b1711] bg-gradient-to-br from-amber-200 to-emerald-500 text-[#102018]">
                        <UserRound className="h-3 w-3" />
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[10px] text-white/55">
                  {status.entrantCount > 0
                    ? `${status.entrantCount} trader${status.entrantCount === 1 ? "" : "s"} already in`
                    : "Be the first to join"}
                </p>
              </div>
            )}

            {/* action — P310 state machine: participating → English
                confirmation; loading → spinner, NEVER a Join button; ready
                with server entered=false → Join; error → English error +
                working Retry (with cached content still visible). */}
            <div className="mt-3.5">
              {entered ? (
                <div className="space-y-1.5">
                  <button
                    disabled
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300/45 bg-gradient-to-r from-emerald-600 to-emerald-400 text-sm font-bold text-white shadow-[0_0_24px_rgba(16,185,129,0.3)]"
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
              ) : ended ? (
                <button disabled className="h-12 w-full rounded-2xl bg-white/10 text-sm text-white/60">Giveaway ended</button>
              ) : canJoin ? (
                <button
                  onClick={() => void join()}
                  disabled={!statusReady || entering}
                  className={cn(
                    "tr-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-400 text-sm font-bold text-white shadow-[0_0_24px_rgba(16,185,129,0.3)] transition-transform duration-150",
                    !entering && "hover:scale-[1.02] active:scale-[0.98]",
                  )}
                >
                  {entering ? (
                    <><span className="h-4 w-4 animate-spin rounded-full border-2 border-[#03140c]/30 border-t-[#03140c]" /> Joining…</>
                  ) : (
                    <>Join the Giveaway</>
                  )}
                </button>
              ) : statusError ? (
                <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-4 text-center">
                  <p className="text-sm font-medium text-red-200" role="alert">Couldn't load your participation status.</p>
                  <button
                    type="button"
                    onClick={() => { setPhase("loading"); loadStatus(true); }}
                    className="mt-2 rounded-full border border-red-300/40 bg-red-400/10 px-5 py-1.5 text-xs font-semibold text-red-100 transition-colors hover:bg-red-400/20"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04]" role="status">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
                  <span className="text-sm text-white/55">Checking your entry…</span>
                </div>
              )}
              <p className="mt-2 text-center text-[10px] text-white/40">
                {status.winners} winners · free entry · drawn server-side after the deadline
              </p>
            </div>
            {entryError && <p className="mt-1 text-center text-[11px] text-red-300">{entryError}</p>}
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
    </div>
  );
}
