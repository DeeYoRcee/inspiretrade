import { useAuth } from "@/hooks/use-auth";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CircleCheck as CheckCircle2, Clock3 } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { fetchGiveawayStatusAuthed, readCachedGiveawayStatus, type GiveawayStatus } from "@/lib/giveaway";
import { cn } from "@/lib/utils";

type SessionKey = "asia" | "london" | "newYork";

type SessionDefinition = {
  key: SessionKey;
  startMinutes: number;
  endMinutes: number;
};

const SESSION_DEFINITIONS: SessionDefinition[] = [
  {
    key: "asia",
    startMinutes: 0,
    endMinutes: 9 * 60,
  },
  {
    key: "london",
    startMinutes: 8 * 60,
    endMinutes: 17 * 60,
  },
  {
    key: "newYork",
    startMinutes: 13 * 60,
    endMinutes: 22 * 60,
  },
];

const SESSION_LABEL_KEYS: Record<SessionKey, "asiaSession" | "londonSession" | "newYorkSession"> = {
  asia: "asiaSession",
  london: "londonSession",
  newYork: "newYorkSession",
};

function getUtcMinutes(date: Date) {
  return date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
}

function formatClock(minutes: number) {
  const normalized = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const mins = Math.floor(normalized % 60);
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function formatCountdown(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/* ---------------------------------------------------------------------------
 * P295 (owner) — the giveaway box is now a REAL gift box drawn as ONE inline
 * SVG (natural 170×128 units): a red-gradient body (#ef4444 → #b91c1c →
 * #7f1d1d) with a darker right-side face for depth, a separate slightly
 * wider lid with a lighter top face, a golden ribbon (#b45309 → #fde68a →
 * #d97706) running down the body and over the lid, a big golden bow (two
 * loops + tails + knot) on top, a soft shadow underneath, and the text on
 * the FRONT face ("GIVEAWAY" bold white; "✓ Joined" / "$NNGK · N days" in
 * #fde68a below). Idle animation (2.6s loop, transform-only): ~half rest,
 * then wiggle ±6° pivoting at the bottom, the lid hops up 8px once and
 * settles; hover stops the wiggle and opens the lid a little; the loop is
 * paused while the box is off-screen or the tab is hidden, and the whole
 * animation block never applies under prefers-reduced-motion. Click, data
 * and every other surface are UNCHANGED.
 * P302 (owner) — the box renders PROPORTIONALLY at ~110×90 (the whole SVG
 * scales, text included, via preserveAspectRatio meet inside the fixed
 * 110×90 button), so "GIVEAWAY" stays readable at the smaller size.
 * ------------------------------------------------------------------------ */
function GiftBoxArt({ prizeLine }: { prizeLine: string }) {
  return (
    <svg
      viewBox="0 0 170 128"
      preserveAspectRatio="xMidYMid meet"
      className="block h-full w-full font-sans"
      aria-hidden
      focusable="false"
    >
      <defs>
        <clipPath id="gwbox-snow-clip">
          <rect x="0" y="0" width="170" height="58" />
        </clipPath>
        <linearGradient id="gwbox-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ef4444" />
          <stop offset="0.45" stopColor="#b91c1c" />
          <stop offset="1" stopColor="#7f1d1d" />
        </linearGradient>
        <linearGradient id="gwbox-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a1616" />
          <stop offset="1" stopColor="#5a0f0f" />
        </linearGradient>
        <linearGradient id="gwbox-lidtop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fb8a8a" />
          <stop offset="1" stopColor="#ef4444" />
        </linearGradient>
        <linearGradient id="gwbox-ribbon" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b45309" />
          <stop offset="0.5" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="gwbox-bow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
        <radialGradient id="gwbox-shadow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.5" />
          <stop offset="0.7" stopColor="#000" stopOpacity="0.22" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* soft shadow under the box — never wiggles */}
      <ellipse cx="84" cy="121" rx="56" ry="6" fill="url(#gwbox-shadow)" />

      <g className="gw-wiggler">
        {/* ---- box body: front face + darker right side face (depth) ---- */}
        <path d="M120 52 L134 58 L134 114 L120 120 Z" fill="url(#gwbox-side)" />
        <rect x="24" y="52" width="96" height="68" rx="3" fill="url(#gwbox-body)" />
        {/* ribbon running down the front */}
        <rect x="64" y="52" width="16" height="68" fill="url(#gwbox-ribbon)" />
        {/* dark scrim so the face text stays readable where the ribbon
            crosses it (P295.1) */}
        <rect x="30" y="76" width="84" height="34" rx="6" fill="rgba(0,0,0,0.36)" />
        {/* face text */}
        <text x="72" y="89" textAnchor="middle" fontSize="15.5" fontWeight="800" fill="#ffffff" letterSpacing="1.6" style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,0.25)" strokeWidth="0.6">
          GIVEAWAY
        </text>
        <text x="72" y="104" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fde68a" letterSpacing="0.4">
          {prizeLine}
        </text>

        <g className="gw-lid">
          {/* ---- separate lid, slightly wider, lighter top face ---- */}
          <path d="M128 42 L138 46.5 L138 54 L128 54 Z" fill="#8f1616" />
          <rect x="18" y="34" width="110" height="9" rx="3" fill="url(#gwbox-lidtop)" />
          <rect x="18" y="42" width="110" height="12" rx="2.5" fill="#cc2b2b" />
          {/* ribbon over the lid (top + lip) */}
          <rect x="64" y="34" width="16" height="20" fill="url(#gwbox-ribbon)" />
          {/* ---- big golden bow: tails, two loops, knot ---- */}
          <path d="M78 30 C 70 34, 61 36, 52 47 L 61 49.5 C 67 41, 73 36.5, 80 33 Z" fill="#d97706" stroke="#b45309" strokeWidth="0.8" />
          <path d="M84 30 C 92 34, 101 36, 110 47 L 101 49.5 C 95 41, 89 36.5, 82 33 Z" fill="#b45309" stroke="#92610a" strokeWidth="0.8" />
          <path d="M76 25 C 60 8, 33 10, 35 24 C 36.5 34, 58 34.5, 76 27 Z" fill="url(#gwbox-bow)" stroke="#8a5a22" strokeWidth="1.2" />
          <path d="M86 25 C 102 8, 129 10, 127 24 C 125.5 34, 104 34.5, 86 27 Z" fill="url(#gwbox-bow)" stroke="#8a5a22" strokeWidth="1.2" />
          <ellipse cx="51" cy="23" rx="9" ry="5" fill="#b45309" opacity="0.45" />
          <ellipse cx="111" cy="23" rx="9" ry="5" fill="#b45309" opacity="0.45" />
          <rect x="74" y="19" width="18" height="12" rx="4.5" fill="#fde68a" stroke="#b45309" strokeWidth="1.2" />
        </g>
      </g>
      {/* P305 — localized snowfall over the bow and lid, clipped above the
          front-face copy so the small tracker box stays readable. */}
      <g clipPath="url(#gwbox-snow-clip)" aria-hidden className="gw-gift-snow">
        {Array.from({ length: 9 }, (_, i) => (
          <circle
            key={i}
            className="gw-gift-flake"
            cx={24 + ((i * 37) % 116)}
            cy={-8 - ((i * 13) % 22)}
            r={i % 3 === 0 ? 2 : 1.25}
            fill="rgba(255,255,255,0.9)"
            style={{
              animationDelay: `${(i * 0.31) % 2.1}s`,
              animationDuration: `${2.3 + (i % 4) * 0.45}s`,
            }}
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * P294 (owner) — Giveaway gift box INSIDE the Forex Session Tracker card.
 * P295 (owner) — the box is a real SVG gift box (see GiftBoxArt) that
 * wiggles + lid-hops on a 2.6s loop; hover opens the lid; the loop pauses
 * off-screen/hidden tab; reduced-motion stays static.
 * P302 (owner) — layout-only change: the box renders at ~110×90 (whole SVG
 * scaled proportionally, text included), takes its OWN far-right column,
 * vertically CENTERED in the card body with 16px of air from the percentage
 * column — it no longer stretches, so the card returns to its natural
 * ~133px height and the TraderLevelCard next to it is never stretched. The
 * wiggle's bottom-pivot sweep stays inside that 16px gutter, so nothing is
 * clipped and no text is touched. Phones keep the same small box centered
 * UNDER the session rows. Status arrives from the parent (one shared
 * fetch); data, logic, animation and the it-giveaway:open click are
 * unchanged. The gift entry point stays visible even when status is unavailable or entries close.
 */
function GiveawayGiftBox({ status, nowMs }: { status: GiveawayStatus | null; nowMs: number }) {
  /* P295 — pause the wiggle loop while off-screen or the tab is hidden */
  const [paused, setPaused] = useState(false);
  const boxRef = useRef<HTMLButtonElement | null>(null);
  const onVisibleRef = useRef(true);
  // The gift entry point is intentionally permanent, even while offline.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (!onVisibleRef.current) return;
      setPaused(!entries.some((e) => e.isIntersecting));
    }, { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const onVis = () => {
      onVisibleRef.current = !document.hidden;
      setPaused(document.hidden);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const s = status;
  const joined = s?.entered === true;
  const daysLeft = s && Number.isFinite(s.deadlineMs) && s.deadlineMs > 0
    ? Math.floor((s.deadlineMs - nowMs) / 86_400_000)
    : null;
  const prize = `$${Math.round((s?.poolUsd ?? 0) / 1000)}K`;
  /* floor matches the owner's own example ("$725K · 28 days" on a 28d+13h
     remainder); the final partial day reads as "ends soon" instead of 0. */
  const prizeLine = joined
    ? "✓ Joined"
    : daysLeft != null && daysLeft > 0
      ? `${prize} · ${daysLeft} day${daysLeft === 1 ? "" : "s"}`
      : s ? (s.ended || s.closed ? "View results" : prize) : "View giveaway";

  return (
    <button
      ref={boxRef}
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("it-giveaway:open"))}
      aria-label="Open the Christmas Giveaway"
      className={cn(
        "gw-gift-btn group relative hidden shrink-0 overflow-visible rounded-xl text-left transition-transform duration-200 ease-out hover:-translate-y-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80",
        /* P302 (owner) — ~110×90 footprint, the SVG letterboxes inside
           (meet) so it scales proportionally.
           P313 (owner) — PHONES NO LONGER SEE THE BOX: the strip above the
           row is the mobile giveaway entry point now, so the box renders
           sm+ only (its own far-right column, vertically centered in the
           card body) and the tracker card returns to its compact height. */
        "h-[90px] w-[110px] sm:block sm:self-center",
        paused && "gw-paused",
      )}
    >
      <span aria-hidden className="pointer-events-none absolute inset-x-0 -top-[38px] z-[1] flex justify-center">
        {/* P318 (owner) — the 3D holiday topper (santa hat + snow-dusted fir
            twigs, gold/red baubles, star, ribbon bow, fairy lights — an
            alpha-keyed PNG asset, client/public/gift-decor-topper.png) sits
            ON the red gift box, covering the engraved bow. It sways WITH the
            box (same 2.6s wiggle cadence, its own bottom pivot) and pauses
            with the box's .gw-paused gate; static under reduced motion. */}
        <img
          src="/gift-decor-topper.png"
          alt=""
          draggable={false}
          className="gw-topper w-[76px] -rotate-[3deg] drop-shadow-[0_5px_10px_rgba(0,0,0,0.45)]"
        />
      </span>
      <GiftBoxArt prizeLine={prizeLine} />
    </button>
  );
}

/**
 * Compact forex session tracker — one thin card with a row per session:
 * name · hours · slim progress bar · percent. Kept intentionally small so it
 * does not push the dashboard content below the fold.
 */
export function SessionTracker() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [now, setNow] = useState(() => new Date());
  /* P284 — entrance: on page load each bar starts at 0 and GLIDES to the
     session's CURRENT position over a long eased animation (rows slide in
     with a slight stagger); the % label counts up in sync with the bar
     instead of snapping, so the whole card reads as one smooth motion. */
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentMinutes = getUtcMinutes(now);
  const currentSeconds = Math.floor(currentMinutes * 60);

  const sessions = useMemo(
    () =>
      SESSION_DEFINITIONS.map((session) => {
        const duration = (session.endMinutes - session.startMinutes) * 60;
        const elapsed = currentSeconds - session.startMinutes * 60;
        const progress = Math.max(0, Math.min(100, (elapsed / duration) * 100));
        const isActive =
          currentMinutes >= session.startMinutes && currentMinutes < session.endMinutes;

        return {
          ...session,
          progress,
          isActive,
          isComplete: currentMinutes >= session.endMinutes,
        };
      }),
    [currentMinutes, currentSeconds],
  );

  /* P284 — smooth % display: while the entrance runs the label glides along
     an ease-out curve toward the real progress (same 1.6s duration + easing
     as the bar width transition), after which it tracks the live value
     directly. Reduced-motion users see the real value immediately. */
  const reduced =
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const [displayProgress, setDisplayProgress] = useState<number[] | null>(null);
  const rafRef = useRef(0);
  const targetRef = useRef<number[]>([]);
  targetRef.current = sessions.map((s) => s.progress);
  useEffect(() => {
    if (!entered || reduced) { setDisplayProgress(null); return; } // null = show the real value
    const DUR = 1600;
    const start = performance.now();
    const step = (tNow: number) => {
      const k = Math.min(1, (tNow - start) / DUR);
      // easeOutQuint — the same deceleration family as the bar's CSS curve
      const e = 1 - Math.pow(1 - k, 4);
      setDisplayProgress(targetRef.current.map((to) => to * e));
      if (k < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [entered, reduced]);

  const activeSessions = sessions.filter((session) => session.isActive);
  const primaryActiveSession = [...activeSessions].sort(
    (a, b) => b.startMinutes - a.startMinutes,
  )[0];
  const nextSession = SESSION_DEFINITIONS.find(
    (session) => session.startMinutes > currentMinutes,
  ) ?? SESSION_DEFINITIONS[0];
  const secondsUntilNext =
    (nextSession.startMinutes - currentMinutes + (nextSession.startMinutes <= currentMinutes ? 1440 : 0)) * 60;
  const allSessionsComplete = sessions.every((session) => session.isComplete);
  const utcTime = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}:${String(now.getUTCSeconds()).padStart(2, "0")}`;

  /* P302 (owner) — ONE shared status fetch drives the box AND the UTC badge
     alignment: while the box column exists, the badge's right edge lines up
     with the percentage column's right edge (110px box + 16px gap = 126px
     inset); when the giveaway ends the box disappears and the badge
     re-aligns to the card edge. No extra fetches — the same 30s-cached
     authed loader the modal host uses. */
  const [gwStatus, setGwStatus] = useState<GiveawayStatus | null>(readCachedGiveawayStatus);
  useEffect(() => {
    let on = true;
    setGwStatus(readCachedGiveawayStatus());
    const refresh = () => { void fetchGiveawayStatusAuthed().then((s) => {
      if (!on) return;
      if (s) setGwStatus(s);
    }); };
    refresh();
    /* P310 — the box only displays the prize line / joined state, so a 60s
       cadence is plenty (was 30s); the shared 30s lib cache means this timer
       costs at most one real request per minute while the dashboard is open,
       and the `it-giveaway:changed` event still updates the box instantly
       after a join from any surface. */
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("it-giveaway:changed", refresh);
    return () => { on = false; clearInterval(timer); window.removeEventListener("it-giveaway:changed", refresh); };
  }, [user?.uid]);
  const boxVisible = true;

  const sessionLabel = (key: SessionKey) => t(SESSION_LABEL_KEYS[key]);
  const trackerStatus = primaryActiveSession
    ? `${sessionLabel(primaryActiveSession.key)} ${t("sessionActive")}`
    : allSessionsComplete
      ? t("allSessionsComplete")
      : t("sessionWaiting");

  return (
    /* P77 — the old mb-6 became the parent grid's gap: the tracker now sits
       in a 4/5 column next to the TraderLevelCard.
       PHASE 103 (phone) — the countdown rides the header's second line next
       to the UTC clock and the bottom row disappears below sm: the card
       stops eating the dashboard's first screen. */
    <div className="h-full rounded-2xl border border-border/25 bg-card/[0.08] px-2 py-2 sm:px-4 sm:py-2.5">
      {/* Compact header: title · status · (phone: countdown + UTC).
          P181 (owner) — on phones this card now sits side-by-side with the
          TraderLevelCard at 3/5 width, so the header wraps tightly and the
          status text hides below xs to keep one clean line. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:gap-x-3">
        <span className="flex items-center gap-1.5 text-primary">
          <Clock3 className="h-3.5 w-3.5" />
          <span className="text-[11px] font-semibold uppercase tracking-wider">
            {t("sessionTracker")}
          </span>
        </span>
        <span className="hidden items-center gap-1.5 text-[11px] font-medium text-muted-foreground min-[480px]:flex">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success/70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
          </span>
          {trackerStatus}
        </span>
        <span className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {!allSessionsComplete && (
            <span className="font-mono text-[10px] text-muted-foreground sm:hidden">
              {sessionLabel(nextSession.key)} → {formatCountdown(Math.max(0, Math.floor(secondsUntilNext)))}
            </span>
          )}
          <span className={cn(
            "rounded bg-secondary/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground",
            /* P302 (owner) — while the gift box column exists, the badge's
               right edge lines up with the percentage column above "100%" */
            boxVisible && "sm:mr-[126px]",
          )}>
            UTC {utcTime}
          </span>
        </span>
      </div>

      {/* P294 (owner) — the session rows + footer live in a flex-1 column and
          the giveaway gift box (when active) takes the right side. P302
          (owner) — the box is a fixed ~110×90 column vertically centered in
          the card body with a 16px gutter (gap-4) from the percentages; the
          rows column keeps defining the card's ~133px height, so the
          TraderLevelCard next to it is never stretched, and there is no
          empty band at the bottom of the card. */}
      <div className="mt-1 flex flex-col gap-1.5 sm:mt-2 sm:flex-row sm:items-stretch sm:gap-4">
        <div className="min-w-0 flex-1">
          {/* One slim row per session */}
          {/* P185 R2 (owner) — the card reads shorter top-to-bottom: tighter
              row spacing and slimmer progress bars on phones */}
          <div className="space-y-0.5 sm:space-y-1.5">
            {sessions.map((session, sessIdx) => (
              <div key={session.key} className="sess-enter flex items-center gap-1.5 sm:gap-3" style={{ animationDelay: `${sessIdx * 110}ms` }}>
                <span
                  className={cn(
                    /* P313 (owner) — "New York" must never clip to
                       "New Y…": the phone label is 52px wide (was 44px
                       with truncate) and WRAPS to two lines when a locale
                       needs it, instead of ellipsizing. */
                    "w-[52px] shrink-0 text-[10px] font-semibold leading-tight sm:w-20 sm:text-xs",
                    // P157 — session colors ride the site THEME (owner: all three
                    // sessions share one theme-consistent accent), not three
                    // hardcoded hues. Active = primary, others stay muted.
                    session.isActive ? "text-primary" : "text-muted-foreground",
                    session.isActive && "drop-shadow-[0_0_6px_hsl(var(--primary)/0.6)]",
                  )}
                >
                  {session.isActive ? sessionLabel(session.key) : session.isComplete ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-success" />
                      {sessionLabel(session.key)}
                    </span>
                  ) : (
                    sessionLabel(session.key)
                  )}
                </span>
                <span className="hidden w-24 shrink-0 font-mono text-[10px] text-muted-foreground sm:block">
                  {formatClock(session.startMinutes)}–{formatClock(session.endMinutes)}
                </span>
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-secondary sm:h-1.5">
                  <span
                    /* P284 — the fill glides in over 1.6s with a long ease-out
                       (matching the % count-up); later live deltas stay smooth */
                    className={cn(
                      "block h-full rounded-full transition-[width] duration-[1600ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                      session.isActive ? "bg-primary" : "bg-primary/35",
                    )}
                    style={{ width: entered ? `${session.progress}%` : "0%" }}
                  />
                </span>
                <span className="w-9 shrink-0 text-right font-mono text-[11px] font-semibold">
                  {Math.round(displayProgress ? displayProgress[sessIdx] : session.progress)}%
                </span>
              </div>
            ))}
          </div>

          {/* Next session countdown — sm+ only (phones read it in the header) */}
          <div className="mt-1.5 hidden items-center justify-end gap-1.5 text-[11px] text-muted-foreground sm:flex">
            {allSessionsComplete ? (
              <span className="font-mono text-success">{t("sessionComplete")}</span>
            ) : (
              <>
                <span>{t("nextSession")}</span>
                <span className="text-primary">{sessionLabel(nextSession.key)}</span>
                <ArrowRight className="h-3 w-3" />
                <span className="font-mono">
                  {t("sessionStartsIn")} {formatCountdown(Math.max(0, Math.floor(secondsUntilNext)))}
                </span>
              </>
            )}
          </div>
        </div>

        <GiveawayGiftBox status={gwStatus} nowMs={now.getTime()} />
      </div>
    </div>
  );
}
