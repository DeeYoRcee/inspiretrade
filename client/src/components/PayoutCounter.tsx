/**
 * P148/P149 — LIVE PAYOUT COUNTER, redesigned into a premium MECHANICAL
 * PAYOUT TICKER (real data, zero fake numbers — the P148 accounting is
 * untouched).
 *
 * Data source: GET /api/payout-stats — the public aggregate endpoint backed
 * by the authoritative completed payout records (withdrawals with status
 * "paid"; pending/rejected/failed never count). The fetch is SHARED
 * module-scope (one request per 45s TTL across every mounted instance),
 * polled every 60s only while the tab is visible, and re-checked when the
 * tab becomes visible again. The ANIMATIONS never trigger network requests.
 *
 * Visuals (P149): every digit is an individual dark-metallic rolling cell —
 * only CHANGED digits roll, each through a forward sequence (correct 9→0
 * carry, like a mechanical odometer) driven by a one-shot CSS animation on
 * a remounted strip. The count-up is a FINITE rAF sequence (easeOutCubic)
 * committed in ~90ms mechanical ticks; once settled, the JS loop stops and
 * idle cost is zero. Decorative layers (LED pulse, light sweep) are pure
 * CSS and pause when the tab is hidden. prefers-reduced-motion: instant
 * swaps, no roll/sweep/pulse. When a REAL new payout arrives (delta between
 * fetches), the digits roll and a temporary "+$X · Paid Out" note floats up.
 *
 * Per the owner's P149 corrections, the "Successful Payouts" counter and the
 * "Realtime aggregate…" subtitle were REMOVED from both placements — the
 * total ticker is the sole centerpiece (the count is still served by the
 * API and used internally to detect real deltas).
 *
 * P152 — ON-LOAD INTRO: when the counter becomes visible with its first REAL
 * fetch in a page session, the board rolls $0.00 → the real lifetime total
 * (duration 2-4s, proportional to the digit count; final value EXACTLY the
 * backend total). Live-payout behavior is preserved (animate from the
 * displayed value to the newest authoritative total — never restart from
 * zero, never lose an increment). Client-side remounts within the same
 * session land on the real total instantly; a genuine page reload may
 * replay the intro. Zero is ONLY an initial visual value — the fetch, the
 * aggregate and every payout record stay untouched (this file performs NO
 * writes at all).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, useReducedMotion, type AnimationPlaybackControls } from "framer-motion";
import { BadgeDollarSign } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { tickerDigits, buildTickerCells, alignDigits } from "@/lib/payout-ticker-core";

export interface PayoutStats {
  totalPaidUsd: number;
  successfulCount: number;
  updatedAt: number | null;
}

const ZERO: PayoutStats = { totalPaidUsd: 0, successfulCount: 0, updatedAt: null };

// ---- shared loader: one network request per TTL across ALL mounted counters
const STATS_TTL_MS = 45_000;
let statsCache: { at: number; data: PayoutStats } | null = null;
let statsInflight: Promise<PayoutStats> | null = null;

/** P237 — exported for read-only consumers (Global Markets hero payout card).
 *  Same shared module fetch/TTL — never a second request, never a write. */
export const fetchPayoutStats = loadStats;

function loadStats(): Promise<PayoutStats> {
  if (statsCache && Date.now() - statsCache.at < STATS_TTL_MS) return Promise.resolve(statsCache.data);
  if (!statsInflight) {
    statsInflight = fetch("/api/payout-stats", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: any) => {
        const data: PayoutStats = j
          ? { totalPaidUsd: Number(j.totalPaidUsd) || 0, successfulCount: Number(j.successfulCount) || 0, updatedAt: j.updatedAt ?? null }
          : statsCache?.data || ZERO;
        statsCache = { at: Date.now(), data };
        return data;
      })
      .catch(() => statsCache?.data || ZERO)
      .finally(() => { statsInflight = null; });
  }
  return statsInflight;
}

const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STEP_MS = 90; // mechanical tick rate of the finite count-up

// P152 — ON-LOAD ZERO→TOTAL INTRO. Module scope = one flag per PAGE SESSION:
// the zero→total intro plays on the first real fetch of a session and never
// again on client-side remounts (Dashboard ⇄ Terminal navigation remounts
// this component constantly — they must NOT replay the intro). A genuine
// full page reload re-evaluates this module, so the intro legitimately
// plays again there. This is a VISUAL ONLY flag — it never touches the
// backend aggregate, paidIds, successfulCount or any payout record.
let introPlayed = false;

// P154 — ULTRA-SMOOTH MECHANICAL DIGIT ROLL. Each digit renders a 30-row
// vertical strip (0-9 ×3 cycles) inside its clipping cell; the strip is
// animated at the ELEMENT level with framer's animate() — transform
// keyframes run on the Web-Animations compositor, so a roll ALWAYS
// completes and a mid-flight retarget continues from the real composited
// position. Rows are exactly 1em (.p149-digit) and the strip is anchored to
// the cell box with a 0.15em half-leading offset (0.15 = (1.3-1)/2), so row
// r maps to translateY (0.15 − r)em — transform-only, zero layout work.
// Before every roll the position is re-normalized by WHOLE CYCLES (visually
// invisible — the strip repeats every 10 rows) and the landing row is
// computed fresh: INTEGER only, ≡ digit (mod 10), strictly forward — every
// roll ends exactly on its digit, carries roll naturally (999 → 1,000
// spins three 9→0 cycles and the new leading cell rolls 0→1), unchanged
// digits never move. No remounts (stable keys), no blinking, no snapping;
// reduced-motion lands instantly; the roll is cancelled on unmount.
const P154_STRIP_ROWS = Array.from({ length: 30 }, (_, i) => i % 10);

function RollCell({ digit, hot, reduced, delay }: { digit: number; hot: boolean; reduced: boolean; delay: number }) {
  // P154b — the strip is animated at the ELEMENT level (framer's animate()
  // runs transform keyframes on the Web-Animations compositor: the roll
  // always COMPLETES and mid-flight retargets continue from the real
  // composited position). The landing row is computed fresh each time from
  // the live position + the digit — integer targets only, so every roll
  // ends EXACTLY on its digit row (never between digits, never drifting).
  const ref = useRef<HTMLSpanElement | null>(null);
  const prevRef = useRef(digit);
  const animRef = useRef<AnimationPlaybackControls | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = digit;
    const delta = ((digit - prev) % 10 + 10) % 10;
    const el = ref.current;
    if (delta === 0 || !el) return;
    const rowPx = parseFloat(getComputedStyle(el).fontSize); // one row = 1em
    let cur = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42 / rowPx;
    // band-normalize by whole cycles: an exact 10-row shift is visually
    // identical (the strip repeats every 10 rows) and keeps every target
    // inside the 30-row strip — no snap, even mid-flight
    cur = cur - 10 * Math.floor((cur - 10) / 10);
    el.style.transform = `translateY(${(0.15 - cur) * rowPx}px)`;
    const base = Math.floor(cur);
    // land on the INTEGER row whose digit is `digit`, always FORWARD
    let to = base + ((digit - (((base % 10) + 10) % 10)) % 10 + 10) % 10;
    if (to < cur) to += 10; // a mid-flight overshoot still rolls forward
    animRef.current?.cancel();
    if (reduced) {
      el.style.transform = `translateY(${(0.15 - to) * rowPx}px)`; // no forced animation
      animRef.current = null;
      return;
    }
    // ζ≈1.0 bezier, ~0.55s, stagger delay for the settle phase
    animRef.current = animate(el,
      { transform: [`translateY(${(0.15 - cur) * rowPx}px)`, `translateY(${(0.15 - to) * rowPx}px)`] },
      { duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: delay / 1000 });
  }, [digit, reduced, delay]);
  // cancel the roll ONLY on unmount (a per-run cleanup would kill in-flight rolls)
  useEffect(() => () => { animRef.current?.cancel(); }, []);
  return (
    <span className={`p149-cell${hot ? " is-hot" : ""}`}>
      <span
        ref={ref}
        className="p149-strip"
        aria-hidden
        style={{ transform: `translateY(${0.15 - (10 + digit)}em)` }}
      >
        {P154_STRIP_ROWS.map((n, k) => (
          <span key={k} className="p149-digit">{n}</span>
        ))}
      </span>
    </span>
  );
}

export default function PayoutCounter({ variant = "panel" }: { variant?: "panel" | "compact" }) {
  const { t } = useLanguage();
  const reduced = useReducedMotion() ?? false;
  const [stats, setStats] = useState<PayoutStats>(ZERO);
  const [loaded, setLoaded] = useState(false);
  const [flash, setFlash] = useState<number | null>(null); // +$ amount of a REAL new payout
  const [paused, setPaused] = useState(false); // decorative animations pause when hidden
  const prevStatsRef = useRef<PayoutStats | null>(null);
  const flashTimer = useRef<any>(null);

  // P148 data flow — unchanged (same endpoint, TTL, poll, visibility refresh)
  useEffect(() => {
    let alive = true;
    const apply = (s: PayoutStats) => {
      if (!alive) return;
      const prev = prevStatsRef.current;
      prevStatsRef.current = s;
      setStats(s);
      setLoaded(true);
      if (prev && s.successfulCount > prev.successfulCount) {
        // a REAL new payout (delta between two fetches) — never simulated
        setFlash(Math.max(0, s.totalPaidUsd - prev.totalPaidUsd));
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(null), 4200);
      }
    };
    loadStats().then(apply);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") loadStats().then(apply);
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadStats().then(apply);
    };
    const onVis = () => setPaused(document.visibilityState !== "visible");
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("visibilitychange", onVis);
    onVis();
    return () => {
      alive = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("visibilitychange", onVis);
      clearTimeout(flashTimer.current);
    };
  }, []);

  // P149 — finite mechanical count-up: rAF easing committed in STEP_MS ticks
  // (one-shot — no continuous JS loop once settled)
  const [display, setDisplay] = useState(0);
  const [settling, setSettling] = useState(false);
  const displayRef = useRef(0);
  const startedRef = useRef(false);
  const loadedRef = useRef(false);
  loadedRef.current = loaded;
  const animRef = useRef<{ from: number; to: number; start: number; dur: number; last: number } | null>(null);
  const rafRef = useRef(0);
  const settleTimer = useRef<any>(null);

  useEffect(() => {
    const target = Math.round((stats.totalPaidUsd || 0) * 100);
    if (reduced) {
      cancelAnimationFrame(rafRef.current);
      animRef.current = null;
      displayRef.current = target;
      setDisplay(target);
      introPlayed = true; // the intro's job (show the real total) is done
      return;
    }
    if (!loadedRef.current) return; // wait for the first REAL fetch — never animate a placeholder
    // P152 — the FIRST apply of a page session animates $0.00 → the real
    // server total (2-4s, proportional to the digit count). Every later
    // apply — in this instance or a remounted one — animates from whatever
    // is on screen now toward the newest authoritative total (real payouts
    // never restart from zero, never skip an increment).
    const isIntro = !startedRef.current && !introPlayed;
    const from = startedRef.current
      ? displayRef.current
      : introPlayed
        ? target // a remount mid-session: land on the real total instantly
        : Math.round(target * 0.95); // P257 — near-target intro: start at 95% of the real total
    startedRef.current = true;
    if (from === target) {
      displayRef.current = target;
      setDisplay(target);
      introPlayed = true;
      return;
    }
    // P152 — duration proportional to the digits being rolled (~2-4s): a
    // 7-slot board sweeps ~3.3s, wider boards cap at 4s, small ones stay ≥2s
    const digits = String(target).length;
    const dur = isIntro ? 1100 : Math.max(2000, Math.min(4000, 2000 + digits * 180)); // P257 — intro finishes the last 5% in ~1.1s
    animRef.current = { from, to: target, start: performance.now(), dur, last: 0 };
    const tick = (now: number) => {
      const a = animRef.current;
      if (!a) return;
      const p = Math.min(1, (now - a.start) / a.dur);
      const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic — spins fast, lands soft
      if (p >= 1) {
        animRef.current = null;
        displayRef.current = a.to;
        setDisplay(a.to);
        setSettling(true); // final digits settle with a slower, staggered roll
        clearTimeout(settleTimer.current);
        settleTimer.current = setTimeout(() => setSettling(false), 800);
        if (a.from === 0 && !introPlayed) introPlayed = true; // the zero→total intro completed
        return;
      }
      if (now - a.last >= STEP_MS) {
        a.last = now;
        displayRef.current = Math.round(a.from + (a.to - a.from) * eased);
        setDisplay(displayRef.current);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [stats.totalPaidUsd, reduced, loaded]);
  useEffect(() => () => { cancelAnimationFrame(rafRef.current); clearTimeout(settleTimer.current); }, []);

  // digit model — derived per render; the previous digits are kept in a ref
  // that the layout effect refreshes AFTER the commit, so this render rolls
  // each changed cell from its previous digit to the new one (forward, with
  // correct carry) while unchanged cells keep their element (key stays).
  const { int, dec, grouped } = tickerDigits(display);
  const curDigits = (int + dec).split("").map(Number);
  const prevDigitsRef = useRef<number[] | null>(null);
  const prevDigits = prevDigitsRef.current ? alignDigits(prevDigitsRef.current, curDigits.length) : null;
  useLayoutEffect(() => { prevDigitsRef.current = curDigits; });

  const cells = buildTickerCells(int, dec);
  const digitEls: React.ReactNode[] = [];
  let di = 0;
  cells.forEach((c, idx) => {
    if (c.sep) {
      digitEls.push(<span key={`sep${idx}`} className="p149-sep" aria-hidden>{c.ch}</span>);
      return;
    }
    const d = curDigits[di];
    // P154 — this cell rolls when its digit changed since the last commit;
    // keys are POSITION-STABLE (no remount between rolls — the motion value
    // keeps its velocity, which is what makes the movement continuous)
    const hot = !reduced && !!prevDigits && prevDigits[di] !== d;
    const delay = settling && hot ? (curDigits.length - 1 - di) * 24 : 0;
    digitEls.push(<RollCell key={`cell${di}`} digit={d} hot={hot} reduced={reduced} delay={delay} />);
    di++;
  });

  // P150 — the badge label is placement-specific: the Dashboard panel keeps
  // "LIVE PAYOUTS" (it has its own "TOTAL PAID OUT" header); the Login strip
  // reads "TOTAL PAYOUTS" and dropped its caption on the owner's request.
  const led = (
    <span className="inline-flex items-center gap-2">
      <span className="p149-led" aria-hidden>
        {!reduced && <span className="p149-led-pulse" />}
        <span className="p149-led-core" />
      </span>
      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">{variant === "compact" ? t("totalPayouts") : t("livePayouts")}</span>
    </span>
  );

  const ticker = (
    <div className="p149-ticker-wrap">
      <span className="p149-cur" aria-hidden>$</span>
      <span className="p149-odometer" role="img" aria-label={`$${grouped} USD`}>
        {digitEls}
      </span>
      {!reduced && <span className="p149-sweep" aria-hidden />}
    </div>
  );

  const flashEl = flash !== null ? (
    <span className="p149-flash" role="status">▲ +${fmt.format(flash)} · {t("justPaidOut")}</span>
  ) : null;

  if (variant === "compact") {
    return (
      <div className={`rounded-xl border border-border/50 bg-card/40 backdrop-blur-md px-4 py-3 p149-size-compact${paused ? " p149-paused" : ""}`}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {led}
          <div className="relative">
            {ticker}
            {flashEl}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-primary/20 bg-card/[0.08] h-full flex flex-col justify-center p-5 relative overflow-hidden p149-size-panel${paused ? " p149-paused" : ""}`}
      style={{ boxShadow: "0 0 34px hsl(213 94% 60% / 0.08)" }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="inline-flex items-center gap-2 text-primary">
          <BadgeDollarSign className="w-5 h-5" />
          <span className="text-sm font-semibold uppercase tracking-wider">{t("totalPaidOut")}</span>
        </span>
        {led}
      </div>
      <div className="relative mt-4 flex justify-center sm:justify-start">
        {ticker}
        {flashEl}
      </div>
    </div>
  );
}
