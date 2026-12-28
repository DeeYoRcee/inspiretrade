import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CircleCheck as CheckCircle2, Clock3 } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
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

      {/* One slim row per session */}
      {/* P185 R2 (owner) — the card reads shorter top-to-bottom: tighter
          row spacing and slimmer progress bars on phones */}
      <div className="mt-1 space-y-0.5 sm:mt-2 sm:space-y-1.5">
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
  );
}
