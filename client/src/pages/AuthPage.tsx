import { useEffect, useRef, useState } from "react";
import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signInWithPopup, signInWithRedirect, sendPasswordResetEmail, sendEmailVerification,
} from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { applySeo } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Lock, Mail, Eye, EyeOff, LineChart, BookOpen, Briefcase, Newspaper, CalendarDays, Gift, TerminalSquare, ArrowRight, Wallet, UserRound, Ticket, BadgeCheck, X, Trophy, Zap, ShieldCheck, GraduationCap, MoveUpRight } from "lucide-react";
import { useLocation } from "wouter";
import HeroGlobe from "@/components/landing/HeroGlobe";
import PlatformSections from "@/components/landing/PlatformSections";
import { motion, AnimatePresence, useReducedMotion, useScroll, useTransform } from "framer-motion";
import PayoutCounter from "@/components/PayoutCounter";
import { HeroPlayground } from "@/components/landing/HeroPlayground";
import { StarField } from "@/components/landing/StarField";
import { Magnetic } from "@/components/landing/Magnetic";
import { ParallaxBox } from "@/components/landing/ParallaxBox";
import { HeroPriceStrip } from "@/components/landing/HeroPriceStrip";
import { clearStoredRef, peekStoredRef, setStoredRef } from "@/lib/referral";
import { checkPromoCode } from "@/lib/partner-api";
import { normalizePromoCode, validatePromoCode } from "@shared/partner-codes";

/**
 * Phase 32 — premium entry redesign. Visual shell only: every auth handler
 * (email sign-in/sign-up, Google, validation, toasts) is the original flow.
 * Sign-up now also fires the mandatory email verification (item 5).
 */

type Mode = "signin" | "signup" | "forgot";

const ECOSYSTEM = [
  { icon: TerminalSquare, label: "Trading Terminal" },
  { icon: BookOpen, label: "Trade Journal" },
  { icon: Briefcase, label: "Prop Firm Tools" },
  { icon: Newspaper, label: "Market News" },
  { icon: CalendarDays, label: "Eco Calendar" },
  { icon: Gift, label: "Rewards" },
];

/** P73 — landing FAQ. Visible copy AND the FAQPage JSON-LD both render from
    this single list, so they can never drift apart. Facts only. */
const LANDING_FAQ = [
  {
    q: "What is InspireTrade?",
    a: "InspireTrade is a web-based trading platform for retail traders. It combines a professional trading terminal, a trade journal, prop firm tools, market news and an economic calendar in one account.",
  },
  {
    q: "Is InspireTrade free?",
    a: "You can create an account and use the trading journal and terminal for free. An optional Premium subscription adds extra features for traders who want more.",
  },
  {
    q: "Which markets does InspireTrade support?",
    a: "Forex and crypto markets with live spot data, including popular instruments such as EURUSD, XAUUSD and BTC.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. InspireTrade runs in the browser on any device, and you can optionally install it as an app on Android, iOS and desktop.",
  },
  {
    q: "Is InspireTrade useful for prop firm traders?",
    a: "Yes. The trade journal and prop firm tools are built to help you track challenges, measure win rate and P&L, and keep a consistent trading routine.",
  },
];

/** P78 — the eight real platform surfaces, one compact card each. Every card
    maps to a shipped feature; nothing invented. */
const FEATURES = [
  { id: "terminal", icon: TerminalSquare, title: "Professional Trading Terminal", desc: "Multi-chart workspaces, drawing tools, indicators and order execution." },
  { id: "journal", icon: BookOpen, title: "Free Trade Journal", desc: "Log trades, track win rate, P&L and streaks automatically." },
  { id: "prop", icon: Briefcase, title: "Custom Prop Challenges", desc: "Build your own challenge — size, rules and payout split." },
  { id: "calendar", icon: CalendarDays, title: "Economic Calendar", desc: "Live macro events with impact filters for your sessions." },
  { id: "news", icon: Newspaper, title: "Live Market News", desc: "Market headlines inside the terminal workspace." },
  { id: "rewards", icon: Gift, title: "Trader Levels & Rewards", desc: "Earn XP, unlock titles, frames and case rewards." },
  { id: "profile", icon: UserRound, title: "Public Trading Profile", desc: "A shareable profile of your stats and achievements." },
  { id: "wallet", icon: Wallet, title: "Wallet & Payments", desc: "USD balance with deposits, withdrawals and prop checkout." },
];

/** P150 (owner) — clicking one of the eight cards opens a SMALL PREVIEW of
    that part of the site: a lightweight mock of the real section (pure CSS/
    SVG, no data, no fake numbers beyond illustrative rows). The full surface
    ships with the free account — the dialog says so honestly. */
function FeaturePreviewArt({ id }: { id: string }) {
  if (id === "terminal") return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-3">
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="font-bold text-foreground">XAUUSD · M15</span>
        <span>4,391.20 <span className="text-success">+0.84%</span></span>
      </div>
      <svg viewBox="0 0 150 52" className="mt-2 h-20 w-full" aria-hidden>
        {[{ x: 8, o: 40, c: 26, up: true }, { x: 28, o: 26, c: 34, up: false }, { x: 48, o: 34, c: 20, up: true }, { x: 68, o: 20, c: 30, up: false }, { x: 88, o: 30, c: 16, up: true }, { x: 108, o: 16, c: 24, up: false }, { x: 128, o: 24, c: 12, up: true }].map((k, i) => (
          <g key={i}>
            <line x1={k.x + 5} y1={k.c - 8} x2={k.x + 5} y2={(k.o + k.c) / 2 + 10} stroke={k.up ? "#22c55e" : "#ef4444"} strokeWidth="1" />
            <rect x={k.x} y={Math.min(k.o, k.c)} width="10" height={Math.abs(k.o - k.c) + 6} fill={k.up ? "#22c55e" : "#ef4444"} opacity="0.85" rx="1" />
          </g>
        ))}
      </svg>
      <div className="mt-2 flex gap-1.5">
        {["M5", "M15", "H1", "H4"].map((tf) => <span key={tf} className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${tf === "M15" ? "bg-primary text-primary-foreground" : "border border-border/60 text-muted-foreground"}`}>{tf}</span>)}
      </div>
    </div>
  );
  if (id === "journal") return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      {[["EURUSD", "Long", "+$42.10"], ["GBPJPY", "Short", "-$18.40"], ["BTCUSD", "Long", "+$96.75"], ["XAUUSD", "Short", "+$23.05"]].map(([s, d, pnl]) => (
        <div key={s} className="flex items-center justify-between border-b border-border/40 py-1.5 last:border-0">
          <span className="font-bold">{s}</span><span className="text-muted-foreground">{d}</span>
          <span className={pnl.startsWith("+") ? "font-number font-bold text-success" : "font-number font-bold text-destructive"}>{pnl}</span>
        </div>
      ))}
    </div>
  );
  if (id === "prop") return (
    <div className="space-y-2 rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      {[["Profit target", 72], ["Max daily loss", 34], ["Max total drawdown", 18], ["Trading days", 55]].map(([label, pct]) => (
        <div key={label as string}>
          <div className="flex justify-between"><span className="text-muted-foreground">{label}</span><span className="font-number font-bold">{pct}%</span></div>
          <div className="mt-1 h-1.5 rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
        </div>
      ))}
    </div>
  );
  if (id === "calendar") return (
    <div className="space-y-1.5 rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      {[["USD", "Non-Farm Payrolls", "high"], ["EUR", "ECB Rate Decision", "high"], ["GBP", "CPI y/y", "medium"], ["JPY", "BoJ Statement", "medium"]].map(([cur, ev, imp]) => (
        <div key={ev} className="flex items-center justify-between border-b border-border/40 py-1.5 last:border-0">
          <span className="font-bold">{cur}</span><span className="flex-1 px-2 text-muted-foreground">{ev}</span>
          <span className={`h-2 w-2 rounded-full ${imp === "high" ? "bg-destructive" : "bg-amber-400"}`} />
        </div>
      ))}
    </div>
  );
  if (id === "news") return (
    <div className="space-y-2 rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      {["Fed minutes signal patience on rate path", "Gold holds gains as dollar slips", "Oil extends rally on supply report", "Bitcoin ETF inflows hit weekly record"].map((h, i) => (
        <div key={h} className="flex items-start gap-2">
          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
          <p className="leading-snug">{h}<span className="ml-1.5 text-muted-foreground">{["2m", "18m", "41m", "1h"][i]} ago</span></p>
        </div>
      ))}
    </div>
  );
  if (id === "rewards") return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      <div className="flex items-center justify-between"><span className="font-bold">Level 7 · Gold Trader</span><span className="text-muted-foreground">2,140 / 3,000 XP</span></div>
      <div className="mt-1.5 h-2 rounded-full bg-secondary"><div className="h-full w-[71%] rounded-full bg-gradient-to-r from-primary to-amber-400" /></div>
      <div className="mt-3 flex gap-1.5">{["Gold", "Diamond", "Frame", "Case"].map((b) => <span key={b} className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-bold text-amber-300">{b}</span>)}</div>
    </div>
  );
  if (id === "profile") return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/20 font-bold text-primary">IT</span><div><p className="font-bold">@traderpro</p><p className="text-muted-foreground">Public trading profile</p></div></div>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">{[["Win rate", "68%"], ["Trades", "214"], ["Best streak", "9"]].map(([l, v]) => <div key={l} className="rounded-lg border border-border/50 bg-card/60 py-1.5"><p className="font-number font-bold text-foreground">{v}</p><p className="text-[9px] text-muted-foreground">{l}</p></div>)}</div>
    </div>
  );
  return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-3 text-[10px]">
      <p className="text-muted-foreground">USD balance</p>
      <p className="font-number text-lg font-bold">$1,240.80</p>
      <div className="mt-2 flex gap-1.5">
        <span className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white">Deposit</span>
        <span className="rounded-lg border border-border/60 px-2.5 py-1 font-bold">Withdraw</span>
        <span className="rounded-lg border border-border/60 px-2.5 py-1 font-bold">Prop checkout</span>
      </div>
    </div>
  );
}

/** Official four-color Google G — inline SVG, no extra dependency. */
function GoogleG() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
    </svg>
  );
}

// P184 (owner) — the landing shows NO invented prices: the floating chips are
// decorative instrument badges (name + abstract sparkline glyph). Live data
// stays inside the authenticated terminal; fake numbers never appear here.
const SYMBOLS = [
  { name: "XAUUSD", up: true, top: "12%", left: "8%", dur: 7 },
  { name: "EURUSD", up: false, top: "30%", left: "58%", dur: 8.5 },
  { name: "BTCUSD", up: true, top: "70%", left: "55%", dur: 9.5 },
];

/** Floating candlestick cluster — legacy mini variant kept for the FAQ art.
 *  (The hero now carries MarketScene3D.) */
function CandleSceneLegacy({ reduced }: { reduced: boolean }) {
  const candles = [
    { x: 10, o: 46, c: 30, wick: [22, 54], up: true },
    { x: 34, o: 34, c: 42, wick: [28, 50], up: false },
    { x: 58, o: 40, c: 22, wick: [16, 48], up: true },
    { x: 82, o: 26, c: 38, wick: [20, 46], up: false },
    { x: 106, o: 36, c: 16, wick: [10, 42], up: true },
    { x: 130, o: 20, c: 32, wick: [14, 40], up: false },
  ];
  return (
    <svg viewBox="0 0 150 70" className="w-full max-w-md h-auto" aria-hidden>
      <defs>
        <linearGradient id="hero-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="hsl(142 71% 45%)" stopOpacity="0.1" />
          <stop offset="100%" stopColor="hsl(142 71% 45%)" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      {/* subtle animated price path behind the candles */}
      <path
        d="M0,58 L18,50 L36,54 L54,38 L72,44 L90,28 L108,33 L126,18 L150,22"
        fill="none" stroke="url(#hero-line)" strokeWidth="1.6" strokeLinecap="round"
        strokeDasharray="240" className="hero-dash" opacity={reduced ? 0.5 : 0.9}
      />
      {candles.map((cd, i) => (
        <motion.g
          key={i}
          animate={reduced ? undefined : { y: [0, i % 2 ? 5 : -5, 0] }}
          transition={{ duration: 5 + i * 0.7, repeat: Infinity, ease: "easeInOut", delay: i * 0.35 }}
        >
          <line x1={cd.x + 7} y1={cd.wick[0]} x2={cd.x + 7} y2={cd.wick[1]} stroke={cd.up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"} strokeWidth="1.4" opacity="0.85" />
          <rect x={cd.x} y={Math.min(cd.o, cd.c)} width="14" height={Math.abs(cd.o - cd.c) + 3} rx="2"
            fill={cd.up ? "hsl(142 71% 45% / 0.28)" : "hsl(348 83% 55% / 0.28)"}
            stroke={cd.up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"} strokeWidth="1.2" />
        </motion.g>
      ))}
    </svg>
  );
}

/** Glowing data particles (few, cheap). */
function Particles({ reduced }: { reduced: boolean }) {
  const dots = Array.from({ length: 9 }, (_, i) => ({
    left: `${6 + (i * 11) % 88}%`, top: `${12 + (i * 27) % 74}%`,
    dur: 6 + (i % 4) * 2, delay: i * 0.6, size: i % 3 === 0 ? 5 : 3,
  }));
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden>
      {dots.map((d, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full bg-primary/40 blur-[1px]"
          style={{ left: d.left, top: d.top, width: d.size, height: d.size }}
          animate={reduced ? undefined : { y: [0, -14, 0], opacity: [0.25, 0.7, 0.25] }}
          transition={{ duration: d.dur, repeat: Infinity, ease: "easeInOut", delay: d.delay }}
        />
      ))}
    </div>
  );
}


/* ================= P242 — AUTH CINEMATIC LAYER ==========================
   Green identity (#101112 stage, #4ade80 accent) for the authentication
   experience ONLY — scoped classes (authc-*), the landing keeps its blue.
   Cursor grid + light follow the pointer with an rAF lerp (fine pointers,
   non-reduced only); the card tilts ±4deg and its gradient border + inner
   glow track the cursor; everything cleans up on unmount. */
function useFinePointer(reduced: boolean) {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    if (reduced || typeof window === "undefined" || !window.matchMedia) { setFine(false); return; }
    const mq = window.matchMedia("(pointer: fine) and (hover: hover)");
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, [reduced]);
  return fine;
}

function AuthCineBackdrop({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const fine = useFinePointer(reduced);
  useEffect(() => {
    if (!fine || !ref.current) return;
    const el = ref.current;
    let tx = -9999, ty = -9999, cx = tx, cy = ty, raf = 0;
    const tick = () => {
      cx += (tx - cx) * 0.12; cy += (ty - cy) * 0.12;
      el.style.setProperty("--amx", `${cx.toFixed(1)}px`);
      el.style.setProperty("--amy", `${cy.toFixed(1)}px`);
      raf = (Math.abs(tx - cx) > 0.5 || Math.abs(ty - cy) > 0.5) ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
    const onMove = (e: PointerEvent) => { tx = e.clientX; ty = e.clientY; kick(); };
    const onLeave = () => { tx = -9999; ty = -9999; kick(); };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [fine]);
  return (
    <div ref={ref} className="authc-backdrop" aria-hidden>
      <div className="authc-blob authc-blob-a" />
      <div className="authc-blob authc-blob-b" />
      <div className="authc-blob authc-blob-c" />
    </div>
  );
}

function AuthTiltCard({ reduced, children }: { reduced: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const fine = useFinePointer(reduced);
  useEffect(() => {
    if (!fine || !ref.current) return;
    const el = ref.current;
    let rx = 0, ry = 0, trx = 0, tryy = 0, px = 50, py = 50, tpx = 50, tpy = 50, raf = 0;
    const tick = () => {
      rx += (trx - rx) * 0.14; ry += (tryy - ry) * 0.14;
      px += (tpx - px) * 0.14; py += (tpy - py) * 0.14;
      el.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      el.style.setProperty("--gx", `${px.toFixed(1)}%`);
      el.style.setProperty("--gy", `${py.toFixed(1)}%`);
      const settled = Math.abs(trx - rx) < 0.02 && Math.abs(tryy - ry) < 0.02 && Math.abs(tpx - px) < 0.1 && Math.abs(tpy - py) < 0.1;
      raf = settled ? 0 : requestAnimationFrame(tick);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
      tryy = Math.max(-4, Math.min(4, (nx - 0.5) * 8));
      trx = Math.max(-4, Math.min(4, -(ny - 0.5) * 8));
      tpx = Math.max(0, Math.min(100, nx * 100));
      tpy = Math.max(0, Math.min(100, ny * 100));
      kick();
    };
    const onLeave = () => { trx = 0; tryy = 0; tpx = 50; tpy = 50; kick(); };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => { el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerleave", onLeave); if (raf) cancelAnimationFrame(raf); };
  }, [fine]);
  return <div ref={ref} className="authc-card">{children}</div>;
}

function RevealWords({ text, reduced, className, delay = 0 }: { text: string; reduced: boolean; className?: string; delay?: number }) {
  if (reduced) return <span className={className}>{text}</span>;
  const words = text.split(" ");
  return (
    <span className={className} aria-label={text}>
      {words.map((w, i) => (
        <motion.span
          key={`${i}-${w}`}
          aria-hidden
          className="inline-block will-change-transform"
          initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 0.5, delay: delay + i * 0.07, ease: [0.16, 1, 0.3, 1] }}
        >
          {w}{i < words.length - 1 ? "\u00A0" : ""}
        </motion.span>
      ))}
    </span>
  );
}

export default function AuthPage() {
  const [mode, setMode] = useState<Mode>("signin");
  // P184 R2 (owner) — the auth panel is REVEALED by the header buttons, not
  // shown by default. null = the interactive 3D playground fills the right
  // side; "signin"/"signup"/"forgot" = the existing panel slides in.
  const [authOpen, setAuthOpen] = useState<null | Mode>(null);
  // P150 — the small feature preview dialog (owner request: clicking one of
  // the eight "One platform, every tool" cards shows that part of the site)
  const [preview, setPreview] = useState<(typeof FEATURES)[number] | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  // P153 (owner) — the two small auth-footer links open these texts
  const [legal, setLegal] = useState<"terms" | "privacy" | null>(null);
  const [resetSent, setResetSent] = useState(false);
  // P175 — optional Partner / Promo Code field (signup only). The typed code
  // rides the EXISTING referral pipeline (stored ref → ReferralApplier →
  // /api/referral?action=apply) — no separate attribution path exists.
  const [promoCode, setPromoCode] = useState("");
  const [promoState, setPromoState] = useState<{ kind: "idle" | "checking" | "valid" | "invalid"; name?: string | null; msg?: string }>({ kind: "idle" });

  // P175 — prefill from a captured ?ref= link when entering signup: the user
  // sees the code that came with the link and may keep or replace it (the
  // field is optional either way; the first-wins capture rule still guards).
  useEffect(() => {
    if (mode !== "signup") return;
    const stored = peekStoredRef();
    if (stored?.code) setPromoCode((cur) => cur || stored.code);
  }, [mode]);

  // P175 — debounced backend availability check. A local-format or reserved
  // word failure answers instantly; a network failure degrades to idle and
  // NEVER blocks the signup (the field is optional).
  useEffect(() => {
    const code = normalizePromoCode(promoCode);
    if (mode !== "signup" || !code) {
      setPromoState({ kind: "idle" });
      return;
    }
    const local = validatePromoCode(code);
    if (!local.ok) {
      setPromoState({
        kind: "invalid",
        msg: local.error === "RESERVED"
          ? "This code is reserved — try another one."
          : local.error === "OFFENSIVE"
            ? "This code is not allowed."
            : "Use 4–10 letters and numbers (A–Z, 0–9).",
      });
      return;
    }
    setPromoState({ kind: "checking" });
    const id = setTimeout(() => {
      checkPromoCode(code)
        .then((r) => {
          if (r.valid) setPromoState({ kind: "valid", name: r.name ?? null });
          else setPromoState({ kind: "invalid", msg: r.error === "NOT_FOUND" ? "Code not found — check the spelling." : "This code is not available." });
        })
        .catch(() => setPromoState({ kind: "idle" }));
    }, 400);
    return () => clearTimeout(id);
  }, [promoCode, mode]);

  const { toast } = useToast();
  const reduced = useReducedMotion() ?? false;

  // P69 SEO: every gated app URL (dashboard, wallet, terminal, …) renders this
  // landing/auth view for anonymous visitors — keep the landing metadata and
  // the canonical "/" here so those URLs consolidate to the homepage instead
  // of becoming duplicate documents.
  useEffect(() => {
    applySeo({ path: "/" });
  }, []);

  // light parallax on the hero visual (pointer-only devices, motion allowed)
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const onHeroMove = (e: React.MouseEvent) => {
    if (reduced) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setTilt({ x: ((e.clientX - r.left) / r.width - 0.5) * 10, y: ((e.clientY - r.top) / r.height - 0.5) * -10 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "forgot") {
        await sendPasswordResetEmail(auth, email);
        setResetSent(true);
        toast({ title: "Reset email sent", description: "Check your inbox for the password reset link." });
      } else if (mode === "signin") {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        // P175 — the promo field's explicit code wins over a captured ?ref=
        // link (the user's deliberate last choice). Attribution itself runs
        // through the existing ReferralApplier pipeline; invalid/empty codes
        // never touch the stored ref (the field stays optional).
        const chosen = normalizePromoCode(promoCode);
        if (chosen && validatePromoCode(chosen).ok) {
          clearStoredRef();
          setStoredRef(chosen);
        }
        // Phase 32: mandatory email verification — the app stays gated
        // (AppLayout → VerifyEmailScreen) until the address is confirmed.
        await sendEmailVerification(cred.user);
        toast({ title: "Verify your email", description: "We sent a confirmation link to your inbox." });
      }
    } catch (error: any) {
      const code = String(error?.code || "");
      const friendly =
        code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found"
          ? "Incorrect email or password."
          : code === "auth/email-already-in-use"
            ? "An account with this email already exists — sign in instead."
            : code === "auth/weak-password"
              ? "Password must be at least 6 characters."
              : code === "auth/too-many-requests"
                ? "Too many attempts — please wait a moment and try again."
                : error?.message || "An error occurred during authentication";
      toast({ title: "Authentication Failed", description: friendly, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error?.code === "auth/popup-blocked") {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      if (error?.code === "auth/popup-closed-by-user") return;
      toast({
        title: "Google Sign-In Failed",
        description: error.message || "Could not sign in with Google",
        variant: "destructive",
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  // P237 (owner) — GLOBAL MARKETS hero copy: white headline, electric-blue
  // second line, the spec's description, REAL CTAs.
  // P238 (owner) — Explore Platform now performs its advertised action:
  // it smooth-scrolls to the real #platform-overview section on THIS page
  // (keyboard activation works — it stays a <button>; the section carries
  // scroll-mt-24 so the sticky header never covers it).
  const [, navigate] = useLocation();
  const scrollToPlatform = () => {
    document.getElementById("platform-overview")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };
  // P238 — subtle scroll-driven "camera approach" on the hero globe: as the
  // visitor scrolls into the platform sections the Earth gently grows and
  // lifts (pure transform, no pinning, skipped entirely for reduced motion).
  const { scrollY } = useScroll();
  const globeScale = useTransform(scrollY, [0, 700], [1, 1.24]);
  const globeLift = useTransform(scrollY, [0, 700], [0, -36]);
  const heroHeadline = (
    <>
      {/* P243 §2 — green atmospheric light behind the headline */}
      <div aria-hidden className="pointer-events-none absolute -top-16 left-1/2 -z-10 h-72 w-[130%] -translate-x-1/2" style={{ background: "radial-gradient(ellipse 60% 55% at 50% 40%, rgba(74,222,128,0.13), transparent 70%)" }} />
      {/* P249b (owner, video reference) — top badge pill with the green dot */}
      <motion.div
        initial={reduced ? undefined : { opacity: 0, y: -8 }}
        animate={reduced ? undefined : { opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-medium tracking-wide text-white/70 backdrop-blur-md"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#4ade80] shadow-[0_0_8px_rgba(74,222,128,0.9)]" />
        Our Capital, Your Success
      </motion.div>
      {/* P240 §3/§5 — refined cinematic entrance: two lines rise out of a
          soft blur in sequence (reduced-motion renders instantly) */}
      <motion.h1
        className="font-display text-[2.6rem] leading-[1.06] font-light tracking-tight text-foreground lg:text-6xl xl:text-[4.4rem]"
        initial={reduced ? undefined : { opacity: 0, y: 16, filter: "blur(7px)" }}
        animate={reduced ? undefined : { opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      >
        Everything About Trading.
        <motion.span
          className="block bg-gradient-to-r from-white via-[#a7f3c6] to-[#4ade80] bg-clip-text pr-2 text-transparent drop-shadow-[0_0_22px_rgba(74,222,128,0.35)]"
          initial={reduced ? undefined : { opacity: 0, y: 14, filter: "blur(7px)" }}
          animate={reduced ? undefined : { opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 0.8, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >All in One Place.</motion.span>
      </motion.h1>
      {/* P249b (owner, video reference) — the four-item icon feature strip */}
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/55">
        {[
          { Icon: Trophy, t: "No time limit prop firm" },
          { Icon: Zap, t: "Fast payouts" },
          { Icon: ShieldCheck, t: "Real performance" },
          { Icon: GraduationCap, t: "Unique programs" },
        ].map(({ Icon, t }, i) => (
          <span key={i} className="inline-flex items-center gap-1.5">
            <Icon className="h-3.5 w-3.5 text-[#4ade80]/80" aria-hidden />
            {t}
          </span>
        ))}
      </div>
      {/* P243 §2 (video reference) — kinetic stacked tagline: the existing
          brand line repeated with a blur/fade falloff (decorative, reduced-
          motion renders it static, hidden on phones) */}
      <div aria-hidden className="p243-kinetic relative mt-6 hidden select-none sm:block">
        <span>All in One Place.</span>
        <span>All in One Place.</span>
        <span>All in One Place.</span>
        <span>All in One Place.</span>
        <span>All in One Place.</span>
      </div>
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Button
          size="lg"
          className="authc-btn rounded-full px-6 font-semibold"
          onClick={() => gotoMode("signup")}
        >
          Start Trading <ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
        <Button
          size="lg"
          variant="ghost"
          className="rounded-full border border-border/60 bg-background/40 px-6 font-medium backdrop-blur-md transition-colors hover:border-primary/40 hover:text-primary"
          onClick={scrollToPlatform}
        >
          Explore Platform
        </Button>
      </div>
      {/* P238 (owner) — the three feature chips were REMOVED: the same themes
          now live as real content in sections 05/06 below. */}
    </>
  );

  const ecosystemGrid = (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-w-2xl">
      {ECOSYSTEM.map(({ icon: Icon, label }, i) => (
        <motion.div
          key={label}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 + i * 0.06, duration: 0.4 }}
          className="group flex items-center gap-2.5 rounded-xl border border-border/50 bg-card/40 backdrop-blur-md px-3.5 py-2.5 transition-all duration-300 hover:border-primary/40 hover:bg-card/70 hover:-translate-y-0.5"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary shadow-[0_0_14px_rgba(22,119,255,0.25)] transition-all duration-300 group-hover:border-primary/60 group-hover:shadow-[0_0_20px_rgba(22,119,255,0.45)]">
            <Icon className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">{label}</span>
        </motion.div>
      ))}
    </div>
  );

  // P184 (owner) — the top-right actions: Log In focuses the sign-in form,
  // Get Started focuses registration. No new auth flows — the same panel.
  const gotoMode = (m: Mode) => {
    setMode(m);
    setResetSent(false);
    setAuthOpen(m);
    if (typeof document !== "undefined") {
      setTimeout(() => document.getElementById("auth-panel")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }), 60);
    }
  };

  return (
    /* P186 R3 (owner) — balanced two-column hero: the LEFT column keeps the
       logo / headline / payout counter / feature navigation; the RIGHT
       column (~46% width) is the large 3D trading environment — never empty. */
    // P203 (owner) — the two-column desktop hero now holds from md (768px)
    // up: small laptops and tablets get the SAME full layout instead of
    // everything collapsing into the stacked phone column.
    <div className={`relative min-h-dvh w-full overflow-x-clip bg-[#09090c] text-foreground grid ${authOpen ? "md:grid-cols-[1.15fr_1fr]" : "md:grid-cols-[1.08fr_0.92fr]"}`}>
      {/* P199 (owner) — ONE soft glow layer across the FULL page, behind all
          content: it replaces the per-half gradients that used to split the
          hero into two visibly different background colors */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 55% 60% at 50% 8%, rgba(74,222,128,0.16), transparent 70%), radial-gradient(ellipse 60% 75% at 75% 80%, rgba(47,224,176,0.16), transparent), radial-gradient(ellipse 58% 70% at 45% 20%, rgba(77,141,255,0.14), transparent)",
        }}
      />
      {/* P239 (owner §3) — the starfield now spans the WHOLE page (z-0, behind
          content, pointer-events-none) and follows it on scroll */}
      <StarField />
      {/* P243 §1/§3 — the P242 cinematic layer now spans the whole PUBLIC
          page: cursor-lit green grid + atmospheric blobs (authc-backdrop CSS
          reused; fine-pointer only for the cursor tracking) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <AuthCineBackdrop reduced={reduced} />
      </div>
      {/* ================= TOP HEADER — logo left · Log In / Get Started right ============ */}
      <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
        {/* P186 R1 fix — cap the wordmark: its intrinsic width (~212px at h-7)
            pushed the Log In / Get Traded pair past narrow viewports */}
        <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="h-7 w-auto max-w-[120px] select-none object-contain sm:h-8 sm:max-w-[150px]" />
        {/* P239 (owner §5) — premium magnetic hover: the buttons drift up to
            ±3px toward the cursor and ease back (fine pointers only,
            reduced-motion respected) */}
        <div className="flex items-center gap-2">
          <Magnetic>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full border border-border/50 bg-background/40 px-4 backdrop-blur-md transition-[color,border-color,transform,box-shadow] hover:scale-[1.02] hover:border-primary/40 hover:text-primary"
              onClick={() => gotoMode("signin")}
            >
              Log In
            </Button>
          </Magnetic>
          <Magnetic>
            {/* P249b (owner, video reference) — white pill CTA with the green
                circular arrow badge */}
            <Button
              size="sm"
              className="group rounded-full bg-white px-4 font-semibold text-black shadow-[0_6px_20px_-8px_rgba(255,255,255,0.4)] transition-transform hover:scale-[1.02]"
              onClick={() => gotoMode("signup")}
            >
              Get Traded
              <span aria-hidden className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#4ade80] text-black transition-transform group-hover:rotate-45">
                <MoveUpRight className="h-3 w-3" strokeWidth={2.5} />
              </span>
            </Button>
          </Magnetic>
        </div>
      </header>
      <HeroPriceStrip className="absolute inset-x-0 top-16 z-20 h-8 sm:top-[72px]" />
      {/* P240 §1 / P241 §3 (owner) — the ticker is RESTORED to its original
          position: a horizontal strip directly under the navbar. The copy
          that P239 put under the Total Payouts panel is removed. */}
      {/* ================= HERO — trading universe (desktop left) ============ */}
      <div
        className="relative hidden min-h-dvh flex-col justify-center px-6 py-16 pt-[104px] md:flex lg:px-10 xl:px-16"
        onMouseMove={onHeroMove}
      >
        <Particles reduced={reduced} />
        {/* P249b (owner, video reference) — dim floating math cards + sparkles:
            the reference entry screen scatters outlined math fragments
            ((12+12), 3y, 5×9 …) across the glow. Decorative only: aria-hidden,
            pointer-events-none, desktop-only, static under reduced motion. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0 hidden select-none lg:block" style={{ opacity: reduced ? 0.5 : 1 }}>
          {[
            { t: "12+12", x: "6%", y: "18%", r: -8, s: 1 },
            { t: "−15+6", x: "30%", y: "12%", r: 6, s: 0.85 },
            { t: "3y", x: "52%", y: "16%", r: -5, s: 1.15 },
            { t: "24", x: "84%", y: "14%", r: 10, s: 1 },
            { t: "17+6−4", x: "88%", y: "34%", r: -7, s: 0.9 },
            { t: "5×9", x: "74%", y: "72%", r: 8, s: 1.05 },
            { t: "−8", x: "8%", y: "58%", r: -12, s: 0.9 },
            { t: "−", x: "40%", y: "84%", r: 4, s: 1.4 },
          ].map((m, i) => (
            <span
              key={i}
              className="absolute rounded-xl border border-white/12 px-2.5 py-1.5 font-number text-lg text-white/12 blur-[0.4px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
              style={{ left: m.x, top: m.y, transform: `rotate(${m.r}deg) scale(${m.s})` }}
            >{m.t}</span>
          ))}
          {[
            { x: "24%", y: "26%" }, { x: "66%", y: "20%" }, { x: "90%", y: "52%" },
            { x: "18%", y: "72%" }, { x: "58%", y: "64%" },
          ].map((d, i) => (
            <span key={`s${i}`} className="absolute h-1 w-1 rounded-full bg-[#7ee08a] shadow-[0_0_8px_rgba(126,224,138,0.8)]" style={{ left: d.x, top: d.y, opacity: 0.55 }} />
          ))}
        </div>
        {/* P189 R8 (owner) — when Log In / Get Traded opens the panel, the
            whole hero GLIDES left (motion, not a snap) and slightly recedes
            so the auth column takes the stage. */}
        <motion.div
          animate={authOpen && !reduced ? { x: -44, scale: 0.97, opacity: 0.92 } : { x: 0, scale: 1, opacity: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          style={reduced ? undefined : { transform: `perspective(900px) rotateX(${tilt.y}deg) rotateY(${tilt.x}deg)` }}
          className="relative z-10 transition-transform duration-200 ease-out will-change-transform"
        >
          <div className="mb-10 flex items-center gap-3">
            <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-10 w-auto object-contain" />
          </div>
          {heroHeadline}
          {/* P148 — LIVE PAYOUT COUNTER: visible without scrolling on the
              desktop hero, real aggregate from /api/payout-stats */}
          <div className="p243-dotgrid relative mt-8 max-w-2xl">
            <PayoutCounter variant="compact" />
          </div>
          <div className="mt-10">{ecosystemGrid}</div>
          <p className="mt-8 text-xs text-muted-foreground/60 max-w-md">
            Real spot data · Professional charts · Prop-account rewards — one serious platform.
          </p>
        </motion.div>
      </div>

      {/* ================= AUTH PANEL (right) ================================ */}
      {authOpen ? (
      <motion.div
        id="auth-panel"
        initial={{ opacity: 0, x: 44 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex scroll-mt-16 items-center justify-center overflow-hidden bg-[#101112] p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh"
      >
        {/* P242 §2 — cinematic green stage: cursor-lit grid + atmosphere */}
        <AuthCineBackdrop reduced={reduced} />
        <Particles reduced={reduced} />
        {/* P184 R2 (owner) — close returns to the 3D playground */}
        <button
          type="button"
          onClick={() => setAuthOpen(null)}
          aria-label="Close"
          className="absolute right-4 top-16 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:border-primary/50 hover:text-primary sm:right-8"
        >
          <X className="h-4 w-4" />
        </button>
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full max-w-md relative z-10"
        >
          {/* mobile compact branding */}
          <div className="flex flex-col items-center mb-6 lg:hidden">
            <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-12 w-auto object-contain mb-3" />
            {/* P73 SEO: the page has ONE h1 (the desktop hero) — this mobile
                branding line is a heading of the auth panel, not of the page */}
            <h2 className="font-display text-xl font-semibold text-center leading-snug">Everything About Trading.<br /><span className="text-muted-foreground">All in One Place.</span></h2>
          </div>

          {/* P242 §3 — floating glass card: 3D tilt + cursor-tracked border */}
          <AuthTiltCard reduced={reduced}>
          <div className="authc-frame shadow-2xl">
          <div className="authc-inner">
            <div className="relative p-6 sm:p-8">
              <div className="hidden lg:flex items-center gap-2.5 mb-6">
                <img src="/logo.png" alt="InspireTrade" draggable={false} className="select-none h-8 w-auto object-contain" />
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={mode}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                >
                  {/* P242 §4 — word-by-word blur-rise reveal per mode */}
                  <RevealWords
                    reduced={reduced}
                    className="font-display text-2xl font-semibold tracking-tight"
                    text={mode === "signin" ? "Welcome Back" : mode === "signup" ? "Create Your Account" : "Reset Password"}
                  />
                  <motion.p
                    className="mt-1.5 text-sm text-[#9aa0a6]"
                    initial={reduced ? undefined : { opacity: 0.35 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.6, delay: 0.3 }}
                  >
                    {mode === "signin"
                      ? "Sign in to continue your trading journey."
                      : mode === "signup"
                        ? "Start tracking your performance — it takes a minute."
                        : "Enter your email and we'll send you a reset link."}
                  </motion.p>
                </motion.div>
              </AnimatePresence>

              {resetSent && (
                <div className="mt-4 rounded-lg border border-success/40 bg-success/10 px-3.5 py-2.5 text-sm text-success">
                  Reset link sent — check your inbox (and spam folder).
                </div>
              )}

              <form onSubmit={handleSubmit} className="authc-form space-y-4 mt-6">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="trader@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9 bg-[#0b0c0d]/60 border-[#26282b] text-white transition-all focus:border-[#4ade80] focus:ring-2 focus:ring-[#4ade80]/20 focus:shadow-[0_0_0_1px_rgba(74,222,128,0.3),0_0_18px_-4px_rgba(74,222,128,0.45)] h-10"
                      required
                    />
                  </div>
                </div>

                {mode !== "forgot" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password">Password</Label>
                      {mode === "signin" && (
                        <button
                          type="button"
                          onClick={() => { setMode("forgot"); setResetSent(false); }}
                          className="text-xs text-muted-foreground hover:text-primary transition-colors"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        name="password"
                        autoComplete={mode === "signin" ? "current-password" : "new-password"}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pl-9 pr-10 bg-[#0b0c0d]/60 border-[#26282b] text-white focus:border-[#4ade80] focus:shadow-[0_0_0_1px_rgba(74,222,128,0.3),0_0_18px_-4px_rgba(74,222,128,0.45)] transition-all h-10"
                        minLength={6}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {/* P175 — optional Partner / Promo Code field (signup only).
                    Confirmed codes show the partner's public name; invalid
                    ones show a helpful hint; the field never blocks signup. */}
                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="promo">Partner / Promo Code <span className="font-normal text-muted-foreground">(optional)</span></Label>
                    <div className="relative">
                      <Ticket className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="promo"
                        type="text"
                        name="promotion"
                        autoComplete="off"
                        placeholder="Enter partner promo code"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                        maxLength={12}
                        className="pl-9 bg-[#0b0c0d]/60 border-[#26282b] text-white focus:border-[#4ade80] focus:shadow-[0_0_0_1px_rgba(74,222,128,0.3),0_0_18px_-4px_rgba(74,222,128,0.45)] transition-all h-10 uppercase"
                      />
                    </div>
                    {promoState.kind === "checking" && (
                      <p className="text-[11px] text-muted-foreground">Checking code…</p>
                    )}
                    {promoState.kind === "valid" && (
                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                        <BadgeCheck className="h-3.5 w-3.5 shrink-0" />
                        {promoState.name
                          ? `Partner code confirmed — ${promoState.name}'s code will be applied.`
                          : "Partner code confirmed — it will be applied to your registration."}
                      </p>
                    )}
                    {promoState.kind === "invalid" && (
                      <p className="text-[11px] text-amber-400">{promoState.msg}</p>
                    )}
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Have a partner code? Enter it here to support your favorite trading partner.
                    </p>
                  </div>
                )}

                <Button type="submit" className="authc-btn w-full h-11 font-semibold" disabled={loading}>
                  <span className="authc-specks" aria-hidden><span style={{ left: "18%" }} /><span /><span /></span>
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      Please wait…
                    </span>
                  ) : mode === "signin" ? (
                    <span className="flex items-center gap-2">Sign In <ArrowRight className="h-4 w-4" /></span>
                  ) : mode === "signup" ? (
                    "Create Account"
                  ) : (
                    "Send Reset Link"
                  )}
                </Button>
              </form>

              {mode === "forgot" ? (
                <div className="text-center text-sm mt-5">
                  <button type="button" onClick={() => setMode("signin")} className="text-[#4ade80] hover:underline font-medium">
                    Back to sign in
                  </button>
                </div>
              ) : (
                <>
                  {/* Google */}
                  <div className="relative mt-6">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border/40" />
                    </div>
                    <div className="relative flex justify-center text-xs">
                      <span className="px-3 bg-card text-muted-foreground">or</span>
                    </div>
                  </div>
                  {/* Phase 32b: premium trading-grade Google button */}
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={googleLoading}
                    className="group relative mt-4 flex h-12 w-full items-center justify-center gap-3 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] font-medium text-foreground transition-all duration-300 hover:border-[#4ade80]/50 hover:from-white/[0.1] hover:shadow-[0_0_28px_-8px_rgba(74,222,128,0.5)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60"
                  >
                    <span className="absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-white/25 to-transparent transition-all duration-300 group-hover:via-[#4ade80]/70" aria-hidden />
                    {googleLoading ? (
                      <span className="h-5 w-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-300 group-hover:scale-105">
                        <GoogleG />
                      </span>
                    )}
                    <span>{googleLoading ? "Signing in…" : "Continue with Google"}</span>
                    <ArrowRight className="h-4 w-4 -translate-x-1 text-muted-foreground opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
                  </button>

                  <div className="text-center text-sm mt-6">
                    <span className="text-muted-foreground">
                      {mode === "signin" ? "New to InspireTrade? " : "Already have an account? "}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
                      className="text-[#4ade80] hover:underline font-medium focus:outline-none"
                    >
                      {mode === "signin" ? "Create an account" : "Sign in"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          </div>
          </AuthTiltCard>

          <p className="mt-5 text-center text-[11px] text-muted-foreground/70">
            By continuing you agree to the InspireTrade{" "}
            <button
              type="button"
              onClick={() => setLegal("terms")}
              className="underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground focus:outline-none"
            >
              terms of service
            </button>{" "}
            and{" "}
            <button
              type="button"
              onClick={() => setLegal("privacy")}
              className="underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground focus:outline-none"
            >
              privacy policy
            </button>
            .
          </p>
        </motion.div>
      </motion.div>
      ) : (
        /* P190 R5b (owner) — the cramped 3D candle stack is replaced by a
           FULL-HEIGHT live terminal: big animated candles, instrument tabs,
           floating chips and an order ticket — the column owns the space
           top-to-bottom instead of leaving awkward bands above and below. */
        /* P197 — no column border/wash: the page background flows
           continuously across BOTH hero columns */
        <div className="relative flex min-h-dvh flex-col justify-center p-4 pt-24 sm:p-8 sm:pt-[104px]">
          {/* P237 (owner) — GLOBAL MARKETS: the right half is now a REAL
              animated 3D Earth (R3F, lazy chunk) with floating real-data
              market cards. The decorative candle art and mock panels are
              replaced entirely; nothing else shares the column. */}
          <div className="absolute inset-x-0 -bottom-12 top-[72px] hidden items-center justify-center md:flex" aria-hidden>
            <motion.div
              className="flex h-full w-full items-center justify-center md:translate-x-[5%] xl:translate-x-[7%]"
              style={reduced ? undefined : { scale: globeScale, y: globeLift }}
            >
              <HeroGlobe reduced={reduced} />
            </motion.div>
            {/* P243 §2 — green horizon arc: the video's planet glow, blending
                the blue Earth into the green stage (decorative) */}
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-44" style={{ background: "radial-gradient(ellipse 70% 60% at 50% 118%, rgba(74,222,128,0.22), rgba(74,222,128,0.07) 45%, transparent 70%)" }} />
          </div>
          {/* P194 mobile entry (owner task 3) — content-first: headline →
              description → Total Payouts → the SAME six feature tiles as the
              desktop left column → a small live XAUUSD preview. The auth form
              stays one tap away via the header's Log In / Get Traded buttons
              (P191 kept: once opened, the phone shows ONLY the form). */}
          <div className="relative z-10 flex flex-col gap-5 md:hidden">
            <div>
              <h2 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight text-foreground">
                Everything About Trading.
                <span className="block text-[#4d9fff] drop-shadow-[0_0_14px_rgba(77,141,255,0.5)]">All in One Place.</span>
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
                Free Trading Terminal. Prop Challenges. Real Performance. Infinite Opportunities.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Button
                  className="authc-btn rounded-full px-5 font-semibold"
                  onClick={() => gotoMode("signup")}
                >
                  Start Trading <ArrowRight className="ml-1 h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  className="rounded-full border border-border/60 bg-background/40 px-5 backdrop-blur-md"
                  onClick={scrollToPlatform}
                >
                  Explore Platform
                </Button>
              </div>
              {/* P238 (owner) — mobile chip row removed with the desktop one */}
            </div>
            {/* P202 (owner) — moved down a touch, and a New Year garland
                strung edge-to-edge right under it (every viewport) */}
            <div className="mt-4 max-w-md">
              <PayoutCounter variant="compact" />
            </div>
            {ecosystemGrid}
            {/* P237 — mobile globe: the same 3D Earth, stacked under the
                hero content (mobile-first fallback renders a CSS sphere
                while the 3D chunk lazy-loads) */}
            <div className="mx-auto w-full max-w-[360px]">
              <HeroGlobe reduced={reduced} />
            </div>
          </div>
        </div>
      )}

      {/* ================= P78 — compact landing body =======================
          The Phase-73 long-copy paragraphs are GONE: the landing body is now
          an icon feature grid, a real-UI preview strip, one final CTA and a
          compact FAQ accordion. The FAQPage JSON-LD below still carries the
          full answers for search engines — visible copy stays short. */}
      {/* P243 §4 — the whole public landing body runs on the green identity:
          --primary is re-scoped to #4ade80 inside this section only, so every
          eyebrow label, border tint and hover accent turns green without
          touching shared components (the dashboard keeps its own theme). */}
      <section className="p243-scope lg:col-span-2 border-t border-border/40 px-6 sm:px-10 xl:px-16 py-14">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: LANDING_FAQ.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            }),
          }}
        />

        <div className="mx-auto max-w-5xl">
          {/* ---- 02 — ENTER THE PLATFORM (P238 Explore Platform target) ---- */}
          <div id="platform-overview" className="scroll-mt-24">
            <motion.p
              className="flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-primary"
              initial={reduced ? undefined : { opacity: 0, y: 12 }}
              whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true }}
            >
              <span className="inline-block h-px w-8 bg-primary/40" aria-hidden />
              02 — Enter the Platform
            </motion.p>
            <h2 className="mt-3 text-center font-display text-2xl font-semibold tracking-tight sm:text-3xl">One platform, every tool</h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted-foreground">
              Free to start. Everything below ships with your account today.
            </p>
            {/* P202 (owner) — the phone grid is 3 rows: 3 cards, then 2
                centered, then 3 (grid-cols-6 spans); sm+ keeps 3/4 columns */}
            <div className="mt-8 grid grid-cols-6 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {FEATURES.map(({ id, icon: Icon, title, desc }, i) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => setPreview(FEATURES.find((f) => f.id === id) || null)}
                  aria-haspopup="dialog"
                  className={`group cursor-pointer rounded-2xl border border-border/50 bg-card/40 p-3 text-left transition-colors hover:border-primary/40 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:p-4 ${(i < 3 || i >= 5) ? "col-span-2" : "col-span-3"} sm:col-span-1`}
                >
                  <Icon className="h-4 w-4 text-primary/80 transition-colors group-hover:text-primary sm:h-5 sm:w-5" />
                  <p className="mt-2 text-xs font-semibold leading-tight sm:mt-2.5 sm:text-sm">{title}</p>
                  <p className="mt-1 hidden text-[11px] leading-snug text-muted-foreground sm:block">{desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* P150 — the small preview dialog: a lightweight mock of the exact
              section the card stands for; nothing is fetched or faked */}
          <Dialog open={!!preview} onOpenChange={(o) => { if (!o) setPreview(null); }}>
            <DialogContent className="max-w-sm rounded-2xl border-border/50 bg-card/95">
              {preview && (
                <>
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base">
                      <preview.icon className="h-4 w-4 text-primary" />
                      {preview.title}
                    </DialogTitle>
                    <DialogDescription>{preview.desc}</DialogDescription>
                  </DialogHeader>
                  <FeaturePreviewArt id={preview.id} />
                  <p className="text-[10px] leading-relaxed text-muted-foreground">
                    A quick look at this section — the full surface ships free with your account.
                  </p>
                  <Button className="rounded-xl" onClick={() => setPreview(null)}>Got it</Button>
                </>
              )}
            </DialogContent>
          </Dialog>

          {/* ---- 2. platform preview — the real terminal look, styled ---- */}
          {/* P239 (owner §6A) — cinematic scroll parallax around the terminal preview */}
          <ParallaxBox reduced={reduced} className="mt-16 scroll-mt-24">
          <div id="preview" className="mt-16 scroll-mt-24">
            <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-card/40 p-6 sm:p-10">
              <Particles reduced={reduced} />
              <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
                <div>
                  {/* P238 — journey numbering: 03 — Trading Terminal */}
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary">03 — Trading Terminal</p>
                  <h3 className="mt-2 font-display text-2xl font-semibold tracking-tight">A serious terminal — right in your browser</h3>
                  <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                    {[
                      "Multi-chart workspaces with drawing tools and indicators",
                      "Live forex, gold and crypto spot data",
                      "Journal, economic calendar and market news in one shell",
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-2">
                        <LineChart className="mt-0.5 h-4 w-4 shrink-0 text-primary/70" />
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="relative">
                  <motion.div
                    className="relative"
                    style={{ transformPerspective: 900 }}
                    initial={reduced ? undefined : { opacity: 0, y: 26, rotateX: 7 }}
                    whileInView={reduced ? undefined : { opacity: 1, y: 0, rotateX: 0 }}
                    viewport={{ once: true, amount: 0.3 }}
                    transition={{ duration: 0.7, delay: 0.12, ease: "easeOut" }}
                  >
                    <CandleSceneLegacy reduced={reduced} />
                  </motion.div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {SYMBOLS.map((s) => (
                      <span key={s.name} className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/60 px-2.5 py-1.5">
                        <span className="text-[10px] font-bold tracking-wide">{s.name}</span>
                        <svg viewBox="0 0 34 12" className="h-2.5 w-7" aria-hidden>
                          <path d={s.up ? "M0,9 L6,6 L12,8 L18,4 L24,6 L30,2" : "M0,3 L6,6 L12,4 L18,8 L24,6 L30,10"} fill="none" stroke={s.up ? "#22c55e" : "#ef4444"} strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
                        </svg>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          </ParallaxBox>

          {/* P238 — sections 04-06: journal / prop firm / rewards, with the
              existing final CTA upgraded to the owner's Section 07 spec */}
          <PlatformSections reduced={reduced} />

          {/* ---- 07 — FINAL CTA (P238 owner spec) ---- */}
          <div id="final-cta" className="relative mt-16 overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 via-transparent to-transparent px-6 py-12 text-center shadow-[0_0_70px_-24px_rgba(74,222,128,0.45)] sm:px-10">
            {/* P240 Scene 05 — soft atmospheric glow behind the final scene
                (P243: green) + the video-reference silk ribbon */}
            <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse 55% 65% at 50% 115%, rgba(74,222,128,0.16), transparent)" }} />
            <svg aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 w-full opacity-40" viewBox="0 0 800 120" fill="none" preserveAspectRatio="none">
              <defs>
                <linearGradient id="p243ribbon" x1="0" y1="0" x2="800" y2="0" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#4ade80" stopOpacity="0.05" />
                  <stop offset="0.45" stopColor="#4ade80" stopOpacity="0.5" />
                  <stop offset="1" stopColor="#22d97a" stopOpacity="0.05" />
                </linearGradient>
              </defs>
              <path d="M-20 90 C 160 20, 320 120, 480 55 S 720 10, 820 60" stroke="url(#p243ribbon)" strokeWidth="26" strokeLinecap="round" style={{ filter: "blur(14px)" }} />
              <path d="M-20 90 C 160 20, 320 120, 480 55 S 720 10, 820 60" stroke="url(#p243ribbon)" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <motion.h3
              className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
              initial={reduced ? undefined : { opacity: 0, y: 18 }}
              whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true }}
            >
              Your Trading Journey Starts Here.
            </motion.h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Create a free account — journal, terminal and rewards included.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" className="authc-btn h-12 w-full rounded-xl px-8 font-semibold sm:w-auto" onClick={() => gotoMode("signup")}>
                Get Started <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
              <Button
                size="lg" variant="ghost"
                className="h-12 rounded-xl border border-border/60 bg-background/40 px-6 font-medium text-muted-foreground backdrop-blur-md"
                onClick={() => navigate("/terminal")}
              >
                Explore Trading Terminal
              </Button>
            </div>
          </div>

          {/* ---- 4. FAQ — compact accordion near the footer ---- */}
          <div id="faq" className="mt-14 scroll-mt-24">
            <h2 className="text-center font-display text-xl font-semibold tracking-tight">Frequently asked questions</h2>
            <div className="mx-auto mt-6 max-w-2xl space-y-2">
              {LANDING_FAQ.map((f) => (
                <details key={f.q} className="group rounded-xl border border-border/50 bg-card/40 px-4 py-3 open:bg-card/70">
                  <summary className="cursor-pointer list-none text-sm font-medium text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center justify-between gap-3">
                      {f.q}
                      <span className="text-muted-foreground transition-transform duration-200 group-open:rotate-45">+</span>
                    </span>
                  </summary>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* P153 (owner) — the auth-footer terms / privacy links open these texts */}
      <LegalDialog kind={legal} onClose={() => setLegal(null)} />

      {/* P187 R7 (owner) — PUBLIC LEGAL FOOTER at the very bottom of the
          landing: small, muted, restrained — full pages, not dialogs */}
      <footer className="border-t border-border/40 py-6">
        <nav aria-label="Legal" className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4 text-[11px] text-muted-foreground/70">
          <a href="/terms" className="transition-colors hover:text-muted-foreground">Terms of Service</a>
          <a href="/privacy-policy" className="transition-colors hover:text-muted-foreground">Privacy Policy</a>
          <a href="/risk-disclaimer" className="transition-colors hover:text-muted-foreground">Risk Disclaimer</a>
          <a href="/pricing" className="transition-colors hover:text-muted-foreground">Pricing</a>
        </nav>
      </footer>
    </div>
  );
}

/**
 * P153 (owner) — compact, honest Terms of Service and Privacy Policy shown
 * from the small auth-footer links ("terms of service" / "privacy policy").
 * Nothing here invents legal entities or jurisdictions: the service is
 * described exactly as it works (a simulated-trading practice platform with
 * platform-issued rewards), support runs through the in-app Support chat.
 */
function LegalDialog({ kind, onClose }: { kind: "terms" | "privacy" | null; onClose: () => void }) {
  const terms = kind === "terms";
  return (
    <Dialog open={kind !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[82vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{terms ? "Terms of Service" : "Privacy Policy"}</DialogTitle>
          <DialogDescription>InspireTrade · last updated December 2026</DialogDescription>
        </DialogHeader>
        {terms ? (
          <div className="space-y-3 text-[13px] leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">1. The service</p>
            <p>InspireTrade provides an educational, simulated-trading environment: a market terminal, a trade journal, practice challenges with demo capital, and platform-issued rewards. Trading here is simulated — no real brokerage account is opened and no real market orders are placed.</p>
            <p className="font-medium text-foreground">2. Your account</p>
            <p>Sign in with an email or Google account. Keep your credentials private; you are responsible for activity under your account. One person may hold one main account — duplicate or colluding accounts can be removed.</p>
            <p className="font-medium text-foreground">3. Fair use</p>
            <p>Do not exploit bugs, automate requests against the APIs, manipulate leaderboards or reward systems, or interfere with other users. Fair-use violations can lead to challenge invalidation, reward cancellation or account suspension.</p>
            <p className="font-medium text-foreground">4. Rewards and payouts</p>
            <p>Rewards shown in the app are platform-issued and are processed for approved requests after a review. Requests tied to cheating, exploit abuse or false identity are void. Reward rules per challenge are shown before you start.</p>
            <p className="font-medium text-foreground">5. No financial advice</p>
            <p>Nothing in InspireTrade is investment advice. Markets shown are for practice and education; real-money trading decisions remain your own responsibility.</p>
            <p className="font-medium text-foreground">6. Availability and changes</p>
            <p>The service evolves: features, reward rules and these terms can change. Material changes are announced in the app. Continued use after a change means acceptance.</p>
            <p className="font-medium text-foreground">7. Contact</p>
            <p>Questions, account deletion or complaints — open the Support chat inside the app; the team answers there.</p>
          </div>
        ) : (
          <div className="space-y-3 text-[13px] leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">1. What we collect</p>
            <p>Your sign-in identity (email, or the basic Google profile), your trading-journal and challenge data that you create, and minimal technical data needed to run the service securely (session, device/browser type, error logs).</p>
            <p className="font-medium text-foreground">2. How it is used</p>
            <p>To provide the terminal, journal, challenges and rewards; to secure accounts; to answer support requests; and to improve the product. We do not sell your personal data.</p>
            <p className="font-medium text-foreground">3. Where it lives</p>
            <p>Data is stored on managed infrastructure (Google Firebase) with access restricted to what the service needs. Traffic runs over HTTPS.</p>
            <p className="font-medium text-foreground">4. Cookies and local storage</p>
            <p>Essential cookies and browser local storage keep you signed in and remember preferences (theme, language, terminal settings). No third-party advertising trackers are used for your personal profile.</p>
            <p className="font-medium text-foreground">5. Sharing</p>
            <p>Your data is not shared with third parties except infrastructure providers needed to run the service, or when the law requires it. Public pages (leaderboards, public profiles) show only the data you choose to publish.</p>
            <p className="font-medium text-foreground">6. Retention and deletion</p>
            <p>Journal and challenge data are kept while your account is active. You can request account and data deletion at any time via the in-app Support chat.</p>
            <p className="font-medium text-foreground">7. Your rights</p>
            <p>You can access, correct or export your journal data in the app, and ask for deletion through Support. We answer every request personally.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
