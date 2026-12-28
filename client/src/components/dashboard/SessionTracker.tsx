import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CircleCheck as CheckCircle2, Clock3 } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { fetchGiveawayStatusAuthed, shouldShowGiveaway, type GiveawayStatus } from "@/lib/giveaway";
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

/* P294 — golden ribbon bow (inline SVG, no assets). The sway animation is a
   SEPARATE inner element from the positioning wrapper so the rotate keyframes
   never fight Tailwind's translate on the same node; transform-only, and the
   CSS disables itself under prefers-reduced-motion. */
function GiftBow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 26" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="gw-bow-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7dc9a" />
          <stop offset="1" stopColor="#c8913f" />
        </linearGradient>
      </defs>
      <path d="M24 13 L14 25 L20 25 L24 17 Z" fill="#b9832f" />
      <path d="M24 13 L34 25 L28 25 L24 17 Z" fill="#a97426" />
      <path d="M24 12 C14 2, 2 4, 3 12 C4 20, 16 20, 24 12 Z" fill="url(#gw-bow-g)" stroke="#8a5a22" strokeWidth="1" />
      <path d="M24 12 C34 2, 46 4, 45 12 C44 20, 32 20, 24 12 Z" fill="url(#gw-bow-g)" stroke="#8a5a22" strokeWidth="1" />
      <rect x="21" y="9" width="6" height="7" rx="2" fill="#f4d898" stroke="#8a5a22" strokeWidth="1" />
    </svg>
  );
}

/**
 * P294 (owner) — Giveaway gift box INSIDE the Forex Session Tracker card.
 * Data, logic and the card's height stay untouched: on sm+ the box occupies the
 * right side (150px wide) and STRETCHES to exactly the rows+footer column's
 * natural height (never forces the card taller); the session bars simply get
 * shorter because the rows column becomes flex-1. On phones it renders as a
 * full-width slim strip BELOW the session rows. The whole box opens the
 * existing giveaway modal (the shared it-giveaway:open event); it hides
 * itself automatically when the giveaway ends or the admin closes entries
 * (server truth via shouldShowGiveaway) — then the bars return to full width.
 * Prize line reads the REAL server config: "$725K · 28 days"; joined users
 * see "✓ Joined" instead. Works on every theme (self-contained colors).
 */
function GiveawayGiftBox() {
  const [status, setStatus] = useState<GiveawayStatus | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let on = true;
    void fetchGiveawayStatusAuthed().then((s) => {
      if (!on) return;
      setStatus(s);
      setReady(true);
    });
    /* days-left only needs minute resolution */
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => { on = false; window.clearInterval(t); };
  }, []);

  if (!ready || !shouldShowGiveaway(status)) return null;
  const s = status as GiveawayStatus;
  const joined = s.entered === true;
  const daysLeft = Number.isFinite(s.deadlineMs) && s.deadlineMs > 0
    ? Math.floor((s.deadlineMs - now) / 86_400_000)
    : null;
  const prize = `$${Math.round(s.poolUsd / 1000)}K`;
  /* floor matches the owner's own example ("$725K · 28 days" on a 28d+13h
     remainder); the final partial day reads as "ends soon" instead of 0. */
  const prizeLine = joined
    ? "✓ Joined"
    : daysLeft != null && daysLeft > 0
      ? `${prize} · ${daysLeft} day${daysLeft === 1 ? "" : "s"}`
      : prize;

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("it-giveaway:open"))}
      aria-label="Open the Christmas Giveaway"
      className="group relative mt-1 w-full shrink-0 overflow-visible rounded-xl bg-gradient-to-b from-[#b91c1c] to-[#7f1d1d] text-left shadow-[0_6px_18px_-6px_rgba(0,0,0,0.55)] ring-1 ring-black/25 transition-transform duration-200 ease-out hover:-translate-y-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80 sm:mt-0 sm:w-[150px] sm:self-stretch"
    >
      {/* bow: positioned wrapper (translate) + inner swaying svg (rotate) */}
      <span className="absolute -top-2.5 left-1/2 z-[1] hidden -translate-x-1/2 sm:block">
        <GiftBow className="gw-bow-sway h-[26px] w-[46px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.4)]" />
      </span>
      <span className="pointer-events-none absolute inset-y-0 left-1/2 hidden w-[9px] -translate-x-1/2 bg-gradient-to-b from-amber-200/45 via-amber-400/40 to-amber-600/45 sm:block" aria-hidden />
      {/* phones: ONE slim full-width row (bow · GIVEAWAY · prize); sm+:
          the vertical 150px gift card */}
      <span className="flex h-full w-full items-center gap-2.5 px-3 py-2 sm:flex-col sm:justify-center sm:gap-1 sm:px-2 sm:pb-2 sm:pt-[22px]">
        <GiftBow className="gw-bow-sway h-5 w-9 shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,0.4)] sm:hidden" />
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white sm:text-center">
          GIVEAWAY
        </span>
        <span
          className={cn(
            "ml-auto font-number text-[10px] font-semibold sm:ml-0 sm:text-center",
            joined ? "text-emerald-200" : "text-[#fde68a]",
          )}
        >
          {prizeLine}
        </span>
      </span>
    </button>
  );
}

/**
 * Compact forex session tracker — one thin card with a row per session:
 * name · hours · slim progress bar · percent. Kept intentionally small so it
 * does not push the dashboard content below the fold.
 */
export function SessionTracker() {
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
          <span className="rounded bg-secondary/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            UTC {utcTime}
          </span>
        </span>
      </div>

      {/* P294 (owner) — the session rows + footer live in a flex-1 column and
          the giveaway gift box (when active) takes the right side; the bars
          simply get shorter, the card height never changes, and with the box
          hidden this wrapper is layout-identical to the previous markup. */}
      <div className="mt-1 flex flex-col gap-1.5 sm:mt-2 sm:flex-row sm:items-stretch sm:gap-2.5">
        <div className="min-w-0 flex-1">
          {/* One slim row per session */}
          {/* P185 R2 (owner) — the card reads shorter top-to-bottom: tighter
              row spacing and slimmer progress bars on phones */}
          <div className="space-y-0.5 sm:space-y-1.5">
            {sessions.map((session, sessIdx) => (
              <div key={session.key} className="sess-enter flex items-center gap-1.5 sm:gap-3" style={{ animationDelay: `${sessIdx * 110}ms` }}>
                <span
                  className={cn(
                    "w-11 shrink-0 truncate text-[10px] font-semibold sm:w-20 sm:text-xs",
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

        <GiveawayGiftBox />
      </div>
    </div>
  );
}
