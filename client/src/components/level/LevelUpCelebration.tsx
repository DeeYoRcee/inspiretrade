/**
 * Phase 78 — Level Up celebration (birthday-style).
 *
 * Fired ONLY on a server-confirmed level increase: economy/{uid}/xp is
 * server-only-write (database.rules.json), and the level shown here is
 * derived from it with the same shared progression math the server uses.
 *
 * Display rules (owner spec):
 *   · exactly ONE celebration per level — the celebrated level is persisted
 *     in RTDB users/{uid}/prefs/levelCelebrated (+ a localStorage mirror for
 *     the instant first paint), so a refresh or re-login never replays it;
 *   · a multi-level jump is ONE overlay: "LEVEL from → LEVEL to";
 *   · a level gained while offline is celebrated on the next visit;
 *   · the very first load initializes the marker to the CURRENT level — an
 *     existing trader is never greeted by a celebration for levels they
 *     reached months ago;
 *   · reduced-motion users get the static glow card (no confetti);
 *   · sound is OFF by default — a small toggle in the overlay enables a
 *     short WebAudio chime, persisted per device.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { get, ref, set } from "firebase/database";
import { PartyPopper, Sparkles, Volume2, VolumeX, X, Palette, Image as ImageIcon, Monitor } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { useEconomy } from "@/hooks/use-economy";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import {
  MAX_LEVEL, RANK_MAJOR_MILESTONES, isRankMilestone, levelForXp, levelStyleFor,
  rewardsForLevel, unlockedTitleForLevel,
} from "@shared/xp";
import { cosmeticsForLevel, type CosmeticGift } from "@shared/cosmetics";
import { cn } from "@/lib/utils";

const CONFETTI_COLORS = ["#fbbf24", "#f472b6", "#34d399", "#38bdf8", "#a78bfa", "#fb7185", "#f97316"];

interface Burst { left: number; delay: number; dur: number; size: number; drift: number; color: string; round: boolean }

/** deterministic pseudo-random burst layout (stable between renders) */
function makeBursts(n: number): Burst[] {
  let seed = 20261129;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  return Array.from({ length: n }, (_, i) => ({
    left: 3 + rnd() * 94,
    delay: rnd() * 0.9,
    dur: 2.6 + rnd() * 2.2,
    size: 6 + Math.floor(rnd() * 8),
    drift: (rnd() - 0.5) * 120,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    round: rnd() > 0.5,
  }));
}

/**
 * P206 (owner) — a multi-level jump (e.g. 5 → 9 in one trade) credits EVERY
 * crossed level's bundle server-side, but the toast/overlay only ever showed
 * the FINAL level's rewards — the rest were silently invisible. Aggregate
 * cases + cosmetic gifts across ALL crossed levels (dedupe by kind:label) so
 * "hamma olgan rewardlari ko'rinsin".
 */
function aggregatedLevelRewards(from: number, to: number) {
  let inspire = 0, gold = 0, trading = 0;
  const giftMap = new Map<string, CosmeticGift>();
  for (let L = from + 1; L <= to; L++) {
    const r = rewardsForLevel(L);
    if (r) { inspire += r.inspire; gold += r.gold; trading += r.trading; }
    for (const g of cosmeticsForLevel(L)) {
      giftMap.set(`${g.kind}:${g.label}`, g);
    }
  }
  const rewards = inspire + gold + trading > 0 ? { inspire, gold, trading } : null;
  return { rewards, gifts: [...giftMap.values()] };
}

/** short ascending chime — only when the user explicitly enabled sound */
export function playLevelUpChime(): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    for (const [i, freq] of [523.25, 659.25, 783.99].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.55);
    }
    setTimeout(() => { void ctx.close(); }, 1400);
  } catch { /* audio unavailable — the celebration is visual anyway */ }
}

export function LevelUpWatcher() {
  const { user } = useAuth();
  const { data: economy } = useEconomy();
  const { t } = useLanguage();
  const reduced = useReducedMotion() ?? false;

  const [celebrated, setCelebrated] = useState<number | null>(null);
  const [show, setShow] = useState<{ from: number; to: number } | null>(null);
  const [soundOn, setSoundOn] = useState(() => {
    try { return localStorage.getItem("it_levelup_sound") === "1"; } catch { return false; }
  });
  const levelRef = useRef(0);

  const level = useMemo(() => levelForXp(Number((economy as unknown as { xp?: number })?.xp) || 0), [economy]);
  levelRef.current = level;

  // load the celebrated marker: LS mirror first (instant), RTDB wins
  useEffect(() => {
    if (!user) { setCelebrated(null); return; }
    let alive = true;
    const lsKey = `it_level_celebrated_${user.uid}`;
    try {
      const cached = Number(localStorage.getItem(lsKey));
      if (Number.isFinite(cached) && cached > 0) setCelebrated(cached);
    } catch { /* private mode */ }
    void (async () => {
      try {
        const snap = await get(ref(db, `users/${user.uid}/prefs/levelCelebrated`));
        const remote = Number(snap.val()) || 0;
        if (!alive) return;
        if (remote > 0) {
          setCelebrated(remote);
        } else {
          // first ever visit — never celebrate the past, mark the present
          const current = levelRef.current || levelForXp(0);
          await set(ref(db, `users/${user.uid}/prefs/levelCelebrated`), current);
          setCelebrated(current);
          try { localStorage.setItem(lsKey, String(current)); } catch { /* private mode */ }
        }
      } catch { /* RTDB unreachable — LS mirror keeps the dedupe */ }
    })();
    return () => { alive = false; };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // fire the celebration exactly once per uncelebrated level gain
  useEffect(() => {
    if (celebrated === null || level <= celebrated) return;
    setShow({ from: celebrated, to: level });
    if (soundOn) playLevelUpChime();
  }, [celebrated, level, soundOn]);

  const close = useCallback(() => {
    if (!show || !user) { setShow(null); return; }
    setShow(null);
    setCelebrated(show.to);
    void set(ref(db, `users/${user.uid}/prefs/levelCelebrated`), show.to).catch(() => {});
    try { localStorage.setItem(`it_level_celebrated_${user.uid}`, String(show.to)); } catch { /* private mode */ }
  }, [show, user]);

  const toggleSound = () => {
    setSoundOn((v) => {
      const next = !v;
      try { localStorage.setItem("it_levelup_sound", next ? "1" : "0"); } catch { /* private mode */ }
      if (next) playLevelUpChime();
      return next;
    });
  };

  if (!show) return null;
  // P191 R9 (owner) — level-up rewards arrive as a bottom-right NOTIFICATION
  // (the way the news push appears), not a fullscreen modal.
  return <LevelUpToast from={show.from} to={show.to} onClose={close} soundOn={soundOn} onToggleSound={toggleSound} t={t} />;
}

/** P191 R9 (owner) — the news-style level-up notification: slides in at the
    bottom-right, lists EVERY reward the level just granted, auto-dismisses
    after 10 seconds (sound toggle kept). */
export function LevelUpToast({ from, to, onClose, soundOn, onToggleSound, t }: {
  from: number; to: number; onClose: () => void; soundOn: boolean; onToggleSound: () => void; t: (k: string) => string;
}) {
  const style = levelStyleFor(to);
  const prevStyle = levelStyleFor(from);
  // P206 (owner) — EVERY crossed level's rewards, not just the final level's
  const { rewards, gifts } = aggregatedLevelRewards(from, to);
  const title = unlockedTitleForLevel(to);
  const prevTitle = unlockedTitleForLevel(from);
  const newTitle = title && title.id !== prevTitle?.id ? title : null;
  const giftIcon = (kind: string) =>
    kind === "theme" ? <Palette className="h-3.5 w-3.5 shrink-0 text-violet-300" />
      : kind === "profile-bg" ? <ImageIcon className="h-3.5 w-3.5 shrink-0 text-violet-300" />
        : <Monitor className="h-3.5 w-3.5 shrink-0 text-violet-300" />;

  useEffect(() => {
    const id = window.setTimeout(onClose, 10000);
    return () => window.clearTimeout(id);
  }, [onClose, to]);

  return (
    <motion.div
      role="status" aria-live="polite"
      initial={{ opacity: 0, x: 60, y: 20 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className="fixed bottom-4 right-4 z-[100] w-[330px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border/60 bg-card/95 shadow-2xl shadow-black/60 backdrop-blur-xl"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-center gap-2 border-b border-border/40 px-3.5 py-2.5" style={{ background: `linear-gradient(90deg, ${style.color}14, transparent 70%)` }}>
        <PartyPopper className="h-4 w-4 shrink-0" style={{ color: style.color }} />
        <span className="font-number text-sm font-black tracking-wide" style={{ color: style.color }}>
          {t("levelUpTitle")} {to}
        </span>
        <span className="truncate text-[11px] font-semibold text-muted-foreground">{style.name}</span>
        <span className="ms-auto flex shrink-0 items-center gap-1">
          <button type="button" onClick={onToggleSound} aria-label="sound" className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground">
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <button type="button" onClick={onClose} aria-label="close" className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
      <div className="space-y-1.5 px-3.5 py-3">
        {newTitle && (
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />{newTitle.name}
          </p>
        )}
        {rewards && rewards.inspire + rewards.gold + rewards.trading > 0 && (
          <p className="flex items-center gap-1.5 text-[11px] text-foreground/90">
            <Sparkles className="h-3 w-3 shrink-0" style={{ color: style.color }} />
            {rewards.inspire > 0 && `${rewards.inspire}× Inspire Case`}
            {rewards.gold > 0 && `${rewards.inspire > 0 ? " · " : ""}${rewards.gold}× Gold Case`}
            {rewards.trading > 0 && `${rewards.inspire + rewards.gold > 0 ? " · " : ""}${rewards.trading}× Trading Case`}
          </p>
        )}
        {gifts.map((g: any, i: number) => (
          <p key={`g${i}`} className="flex items-center gap-1.5 text-[11px] text-foreground/90">
            {giftIcon(g.kind)}<span className="truncate">{g.label}</span>
          </p>
        ))}
        {!rewards && !gifts.length && !newTitle && (
          <p className="text-[11px] text-muted-foreground">{t("levelUpTitle")} {from} → {to}</p>
        )}
      </div>
    </motion.div>
  );
}

/** exported for the dev harness — the watcher itself never mounts the overlay
    with static props in the real app */
export function LevelUpOverlay({ from, to, onClose, soundOn, onToggleSound, reduced, t }: {
  from: number; to: number; onClose: () => void; soundOn: boolean; onToggleSound: () => void; reduced: boolean; t: (k: string) => string;
}) {
  const style = levelStyleFor(to);
  const prevStyle = levelStyleFor(from);
  // P206 (owner) — EVERY crossed level's rewards, not just the final level's
  const { rewards, gifts } = aggregatedLevelRewards(from, to);
  const giftIcon = (kind: string) =>
    kind === "theme" ? <Palette className="h-3.5 w-3.5 shrink-0 text-violet-300" />
      : kind === "profile-bg" ? <ImageIcon className="h-3.5 w-3.5 shrink-0 text-violet-300" />
        : <Monitor className="h-3.5 w-3.5 shrink-0 text-violet-300" />;
  const title = unlockedTitleForLevel(to);
  const prevTitle = unlockedTitleForLevel(from);
  const newTitle = title && title.id !== prevTitle?.id ? title : null;
  // PHASE 104 — rank & prestige treatment: a tier ENTRY (Rookie to
  // Skilled Trader, 99 to 100 TRADING LEGEND, any prestige tier, 1000) shows
  // the new rank name big in its own colors; the spec's special milestones
  // (100/200/300/500/900/1000) get a bigger celebration and the ultimate rank
  // gets the most exclusive one. Ordinary level-ups stay exactly as they
  // were (no extra animation noise during normal XP updates).
  const enteredNewTier = style.id !== prevStyle.id;
  const isMilestone = isRankMilestone(to);
  const isMajor = (RANK_MAJOR_MILESTONES as readonly number[]).includes(to);
  const isUltimate = to >= MAX_LEVEL;
  const bursts = useMemo(() => makeBursts(isUltimate ? 90 : isMajor ? 60 : 38), [isUltimate, isMajor]);

  return (
    <div
      role="dialog" aria-modal="true" aria-label={t("levelUpTitle")}
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-black/70 backdrop-blur-sm px-4 py-6"
      style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
    >
      {/* confetti + glow (desktop-grade, skipped for reduced motion) */}
      {!reduced && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {bursts.map((b, i) => (
            <motion.span
              key={i}
              className={cn("absolute top-[-4%] shadow-lg", b.round ? "rounded-full" : "rounded-[2px]")}
              style={{ left: `${b.left}%`, width: b.size, height: b.round ? b.size : b.size * 0.6, backgroundColor: b.color }}
              initial={{ y: "-10vh", opacity: 0, rotate: 0 }}
              animate={{ y: "110vh", x: b.drift, opacity: [0, 1, 1, 0.9, 0], rotate: 420 + i * 37 }}
              transition={{ duration: b.dur, delay: b.delay, ease: "easeIn" }}
            />
          ))}
          <motion.div
            className="absolute left-1/2 top-1/2 h-[46vmin] w-[46vmin] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: `radial-gradient(circle, ${style.color}33 0%, transparent 65%)` }}
            animate={{ scale: [0.9, 1.08, 0.95, 1.05], opacity: [0.5, 0.9, 0.6, 0.85] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>
      )}

      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.82, y: 22 }}
        animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: -14 }}
        transition={{ type: "spring", stiffness: 220, damping: 20 }}
        className="relative z-10 w-full max-w-sm rounded-3xl border border-border/60 bg-card/95 p-6 text-center shadow-2xl shadow-black/50 sm:p-8"
      >
        {/* sound + skip chrome */}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-3">
          <button
            onClick={onToggleSound} aria-label={soundOn ? "Mute celebration sound" : "Play celebration sound"}
            className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button onClick={onClose} aria-label="Skip celebration" className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <motion.div
          initial={reduced ? undefined : { rotate: -12, scale: 0.8 }}
          animate={reduced ? undefined : { rotate: 0, scale: 1 }}
          transition={{ delay: 0.15, type: "spring", stiffness: 260, damping: 14 }}
          className={`mx-auto mt-6 flex h-16 w-16 items-center justify-center rounded-full ${style.animated && !reduced ? "it-rank-badge-shimmer" : ""}`}
          style={style.gradient
            ? { background: style.gradient, border: `2px solid ${style.color}66`, boxShadow: `0 0 34px ${style.color}55` }
            : { backgroundColor: `${style.color}1f`, border: `2px solid ${style.color}66`, boxShadow: `0 0 34px ${style.color}55` }}
        >
          <PartyPopper className="h-8 w-8" style={{ color: style.text ?? style.color }} />
        </motion.div>

        <h2 className="mt-4 font-display text-3xl font-black uppercase tracking-wide sm:text-4xl">
          <motion.span
            className="bg-gradient-to-r bg-clip-text text-transparent"
            style={{ backgroundImage: `linear-gradient(90deg, ${prevStyle.color}, ${style.color}, #fbbf24, ${style.color})`, backgroundSize: "220% auto" }}
            animate={reduced ? undefined : { backgroundPosition: ["0% center", "100% center", "0% center"] }}
            transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
          >
            LEVEL UP!
          </motion.span>
        </h2>
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
          Congratulations, Trader!
        </p>

        {/* PHASE 104 - the new RANK, in its own colors (tier entries only) */}
        {enteredNewTier && (
          <div className="mt-3">
            {isUltimate && (
              <p className="text-[10px] font-black uppercase tracking-[0.3em] text-amber-300">MAX LEVEL 1000</p>
            )}
            {isMilestone && !isUltimate && (
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground">
                {isMajor ? "Prestige Rank" : "New Rank"}
              </p>
            )}
            <motion.p
              initial={reduced ? undefined : { scale: 0.7, opacity: 0 }}
              animate={reduced ? undefined : { scale: 1, opacity: 1 }}
              transition={{ delay: 0.5, type: "spring", stiffness: 260, damping: 14 }}
              className={`mt-0.5 text-2xl font-black uppercase tracking-wide ${style.animated && !reduced ? "it-rank-badge-shimmer" : ""}`}
              style={style.gradient
                ? {
                    backgroundImage: style.gradient,
                    WebkitBackgroundClip: "text", backgroundClip: "text",
                    color: "transparent",
                    backgroundSize: "220% auto",
                  }
                : { color: style.color, textShadow: `0 0 26px ${style.color}55` }}
            >
              {style.name}
            </motion.p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/80">
              {isUltimate ? "The ultimate InspireTrade rank" : t("rankUnlockedSubtitle")}
            </p>
          </div>
        )}

        {/* from → to transition */}
        <div className="mt-6 flex items-center justify-center gap-3 sm:gap-4">
          <div className="text-center">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/70">{t("levelWas")}</p>
            <motion.p
              initial={reduced ? undefined : { scale: 1 }}
              animate={reduced ? undefined : { scale: [1, 1.12, 1] }}
              transition={{ delay: 0.4, duration: 0.8 }}
              className="font-number text-3xl font-bold text-muted-foreground line-through decoration-2"
            >{from}</motion.p>
          </div>
          <motion.span
            initial={reduced ? undefined : { x: -8, opacity: 0.4 }}
            animate={reduced ? undefined : { x: [0, 6, 0], opacity: 1 }}
            transition={{ delay: 0.7, duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
            className="text-2xl font-black"
            style={{ color: style.color }}
          >→</motion.span>
          <div className="text-center">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/70">{t("levelNow")}</p>
            <motion.p
              initial={reduced ? undefined : { scale: 0.4, opacity: 0 }}
              animate={reduced ? undefined : { scale: 1, opacity: 1 }}
              transition={{ delay: 0.85, type: "spring", stiffness: 300, damping: 12 }}
              className="font-number text-5xl font-black"
              style={{ color: style.color, textShadow: `0 0 22px ${style.color}66` }}
            >{to}</motion.p>
          </div>
        </div>

        {/* what the new level unlocks — only real schedule entries */}
        {(newTitle || rewards || gifts.length > 0) && (
          <div className="mt-5 space-y-1.5 rounded-2xl border border-border/50 bg-background/40 px-3 py-3">
            <p className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              <Sparkles className="h-3 w-3" />{t("levelUnlocked")}
            </p>
            {newTitle && (
              <p className="text-sm font-bold" style={{ color: style.color }}>
                {newTitle.name} title & frame
              </p>
            )}
            {rewards && (rewards.inspire + rewards.gold + rewards.trading > 0) && (
              <p className="text-xs text-muted-foreground">
                {rewards.inspire > 0 && `${rewards.inspire}× Inspire Case`}
                {rewards.gold > 0 && `${rewards.inspire > 0 ? " · " : ""}${rewards.gold}× Gold Case`}
                {rewards.trading > 0 && `${rewards.inspire + rewards.gold > 0 ? " · " : ""}${rewards.trading}× Trading Case`}
              </p>
            )}
            {/* P172 — cosmetic gifts of this exact level */}
            {gifts.length > 0 && (
              <div className="flex flex-col gap-1 pt-0.5">
                {gifts.map((g) => (
                  <p key={`${g.kind}:${g.id}`} className="flex items-center justify-center gap-1.5 text-xs font-semibold text-violet-200">
                    {giftIcon(g.kind)}{g.label}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {isUltimate && (
          <p className="mt-5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-300">
            INFINITE LEGEND — MAX LEVEL 1000. There is nothing above this rank.
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {/* P81 §9 — the inline level-color background left the label unreadable
              on light fills (white-on-white). Theme classes guarantee contrast. */}
          <Button onClick={onClose} className="h-11 flex-1 rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary/90">
            Continue
          </Button>
          <Button onClick={onClose} variant="outline" className="h-11 rounded-xl">
            Skip
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
