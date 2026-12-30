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
import EnergyHome from "@/components/landing/EnergyHome";
import { Marquee, WhatWeDo, About, Ecosystem, Process, PlatformRows, PropPricing, MarketsStrip, FinalCta } from "@/components/landing/AgenciyHome";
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
  // P256 (owner) — when the auth card is opened from the public homepage
  // (Login / Get Traded), it renders as a floating overlay ON TOP of the
  // homepage instead of replacing it with the two-column layout.
  const [overlayAuth, setOverlayAuth] = useState(false);

  // P259 — lock the homepage behind the auth overlay; the card scrolls instead
  useEffect(() => {
    if (!overlayAuth) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [overlayAuth]);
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
  /* P252 — a tiny stagger wrapper for the hero supporting block */
  const RevealText = ({ reduced: r2, children }: { reduced: boolean; children: React.ReactNode }) =>
    r2 ? <div>{children}</div> : (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    );
  const heroHeadline = (
    <>
      {/* P243 §2 — green atmospheric light behind the headline */}
      <div aria-hidden className="pointer-events-none absolute -top-16 left-1/2 -z-10 h-72 w-[130%] -translate-x-1/2" style={{ background: "radial-gradient(ellipse 60% 55% at 50% 40%, rgba(74,222,128,0.13), transparent 70%)" }} />
      {/* P252 — Agenciy editorial hero (owner spec §1): oversized light-sans
          first line + italic serif accent line, right-aligned muted supporting
          paragraph, hairline rule, then the two CTAs. Reduced-motion renders
          instantly (P240 rule). */}
      <motion.h1
        initial={reduced ? undefined : { opacity: 0, y: 22, filter: "blur(6px)" }}
        animate={reduced ? undefined : { opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="font-display text-[clamp(2.4rem,5.6vw,4.3rem)] font-light leading-[1.02] tracking-tight"
      >
        Trade Smarter.
        <motion.span
          initial={reduced ? undefined : { opacity: 0, y: 18 }}
          animate={reduced ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="block"
        >
          {/* P252 — the gradient lives on a STATIC inner span: framer strips
              background styles off animated elements */}
          <span
            className="text-transparent"
            style={{
              fontFamily: "Georgia, 'Times New Roman', serif",
              fontStyle: "italic",
              backgroundImage: "linear-gradient(100deg, hsl(var(--foreground)) 25%, hsl(var(--primary)) 100%)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
            }}
          >
            Grow Stronger.
          </span>
        </motion.span>
      </motion.h1>
      {/* P252 §1 — supporting message, second half fades (Agenciy pattern) */}
      <RevealText reduced={reduced}>
        <p className="mt-6 max-w-xl text-sm leading-relaxed sm:text-base">
          <span className="text-foreground/90">A complete trading ecosystem with professional tools, </span>
          <span className="text-muted-foreground">prop challenges, analytics and rewards.</span>
        </p>
        <div className="mt-8 h-px w-full max-w-md bg-border/60" />
        <div className="mt-6 flex flex-wrap items-center gap-6">
          <Button
            size="lg"
            onClick={() => gotoMode("signup")}
            className="h-12 rounded-full bg-foreground px-8 text-sm font-semibold text-background transition-transform duration-200 hover:scale-[1.02]"
          >
            Get Started
          </Button>
          <button
            onClick={scrollToPlatform}
            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-foreground/90 transition-colors hover:text-primary"
          >
            Explore Platform
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
        </div>
      </RevealText>
      {/* P238 (owner) — the three feature chips were REMOVED: the same themes
          now live as real content in sections 05/06 below. */}
    </>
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

  // P252 phase 1 (owner) — EXACT Agenciy reference recreation: while no
  // auth panel is open, the public homepage IS the reference clone. The
  // P256 — auth panel rebuilt as a standalone node (the same handlers and
  // state as before — handleSubmit / handleGoogleSignIn / mode — reused).
  // P313 (owner) — MOBILE (<640px): the panel is a FULL-SCREEN SHEET —
  // fixed inset-0 / 100dvh with its own scroll, a sticky logo+X top bar,
  // and margin:auto centering so the top of the card can never be cut off
  // when the content is taller than the screen. No card inside another
  // scrolling box, no visible side scrollbar. Desktop is unchanged.
  const closeAuth = () => { setAuthOpen(null); setOverlayAuth(false); };
  const authPanelNode = (
    <motion.div
      id="auth-panel"
      initial={{ opacity: 0, x: 44 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "authc-neutral fixed inset-0 z-[80] flex flex-col overflow-y-auto overscroll-contain bg-[#101112] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "sm:relative sm:inset-auto sm:z-auto sm:scroll-mt-16 sm:items-center sm:justify-center",
        overlayAuth
          ? "sm:max-h-[calc(100dvh-24px)] sm:w-full sm:overflow-y-auto sm:overscroll-contain sm:rounded-2xl sm:bg-transparent lg:max-h-none lg:overflow-visible"
          : "sm:min-h-dvh sm:overflow-hidden sm:p-4 sm:pt-24 sm:p-8 sm:pt-[104px]",
      )}
    >
      {/* P313 — MOBILE top bar: logo left (22px) · X right, ONE row, sticky
          over the scrolling sheet; replaces the old floating X that used to
          overlap the headline. sm+ keeps the original floating close. */}
      <div className="sticky top-0 z-30 flex shrink-0 items-center justify-between gap-3 bg-[#101112]/95 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+10px)] backdrop-blur sm:hidden">
        <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="h-[22px] w-auto select-none object-contain" />
        <button
          type="button"
          onClick={closeAuth}
          aria-label="Close"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:border-primary/50 hover:text-primary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {!overlayAuth && <AuthCineBackdrop reduced={reduced} />}
      {!overlayAuth && <Particles reduced={reduced} />}
      <button
        type="button"
        onClick={closeAuth}
        aria-label="Close"
        className={`absolute ${overlayAuth ? "right-3 top-3" : "right-4 top-16"} z-20 hidden h-8 w-8 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:border-primary/50 hover:text-primary sm:flex ${overlayAuth ? "" : "sm:right-8"}`}
      >
        <X className="h-4 w-4" />
      </button>
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        /* P313 — margin:auto centering inside the flex-column sheet: when
           the content is taller than the screen the margins collapse and
           the card scrolls from the very top — never clipped. */
        className="relative z-10 mx-auto my-auto w-full max-w-md px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 sm:px-0 sm:pb-0 sm:pt-0"
      >
        {/* the big mobile headline is hidden on phones (the top bar logo
            replaces it); sm-md keeps it, lg+ uses the desktop logo row */}
        <div className="mb-6 hidden flex-col items-center sm:flex lg:hidden">
          <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="mb-2 h-6 w-auto select-none object-contain" />
          <h2 className="font-display text-[20px] font-semibold leading-snug text-center">
            Everything About Trading.<br /><span className="text-muted-foreground">All in One Place.</span>
          </h2>
        </div>
        <AuthTiltCard reduced={reduced}>
          <div className="authc-frame shadow-2xl">
            <div className="authc-inner">
              <div className="relative p-4 sm:p-6 lg:p-10">
                <div className="hidden lg:flex items-center gap-2.5 mb-6">
                  <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="h-8 w-auto select-none object-contain" />
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={mode}
                    initial={reduced ? undefined : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -12 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                  >
                    <h3 className="font-display text-2xl font-semibold text-foreground">
                      {mode === "signin" ? "Welcome Back" : mode === "signup" ? "Create Your Account" : "Reset Password"}
                    </h3>
                    <p className="authc-hide-short mt-1.5 text-sm text-muted-foreground">
                      {mode === "signin"
                        ? "Sign in to continue your trading journey."
                        : mode === "signup"
                          ? "One account — terminal, prop challenges, journal and rewards."
                          : "Enter your email and we will send a reset link."}
                    </p>
                    {resetSent && (
                      <p className="mt-4 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
                        Reset email sent — check your inbox.
                      </p>
                    )}
                    <form
                      className="mt-4 space-y-3 sm:mt-6 sm:space-y-4"
                      onSubmit={(e) => { e.preventDefault(); void handleSubmit(e); }}
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="auth-email">Email</Label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="auth-email"
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="trader@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                            className="h-[46px] pl-9 text-base sm:h-11"
                          />
                        </div>
                      </div>
                      {/* P260 — password on Sign in AND Sign up; Forgot on Sign in only */}
                      {mode !== "forgot" && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label htmlFor="auth-password">Password</Label>
                            <button
                              type="button"
                              onClick={() => { setMode("forgot"); setResetSent(false); }}
                              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                            >
                              Forgot password?
                            </button>
                          </div>
                          <div className="relative">
                            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              id="auth-password"
                              type={showPassword ? "text" : "password"}
                              required
                              autoComplete={mode === "signin" ? "current-password" : "new-password"}
                              placeholder="••••••••"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="h-[46px] pl-9 pr-10 text-base sm:h-11"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? "Hide password" : "Show password"}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                      )}
                      {mode === "signup" && (
                        <div className="space-y-1.5">
                          <Label htmlFor="auth-promo">Partner / Promo Code <span className="text-muted-foreground">(optional)</span></Label>
                          <div className="relative">
                            <Ticket className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              id="auth-promo"
                              type="text"
                              placeholder="Enter code"
                              value={promoCode}
                              onChange={(e) => setPromoCode(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="h-[46px] pl-9 text-base sm:h-11"
                            />
                          </div>
                          {promoState.kind === "valid" && promoState.name && (
                            <p className="text-xs text-primary">Code applied — {promoState.name}</p>
                          )}
                          {promoState.kind === "invalid" && (
                            <p className="text-xs text-destructive">{promoState.msg || "Invalid code"}</p>
                          )}
                        </div>
                      )}
                      <Button type="submit" disabled={loading} className="h-[46px] w-full gap-2 text-base sm:h-11">
                        {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
                        {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send Reset Link"}
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </form>
                    <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground sm:my-5">
                      <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
                    </div>
                    <Button type="button" variant="outline" disabled={googleLoading} onClick={handleGoogleSignIn} className="h-[46px] w-full gap-2.5 sm:h-11">
                      {googleLoading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51z" />
                        </svg>
                      )}
                      Continue with Google
                    </Button>
                    <div className="mt-4 text-center text-sm sm:mt-6">
                      <span className="text-muted-foreground">
                        {mode === "signin" ? "New to InspireTrade? " : "Already have an account? "}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setResetSent(false); }}
                        className="font-medium text-[#dbe2ea] transition-colors hover:underline focus:outline-none"
                      >
                        {mode === "signin" ? "Create an account" : "Sign in"}
                      </button>
                    </div>
                    <p className="mt-3 text-center text-[11px] text-muted-foreground/70 sm:mt-5">
                      By continuing you agree to the InspireTrade terms of service and privacy policy.
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </AuthTiltCard>
      </motion.div>
    </motion.div>
  );

  // P256 (owner) — Login / Get Traded from the homepage: the auth card floats
  // OVER the homepage (dimmed + blurred backdrop). No navigation, no grids.
  if (overlayAuth) {
    return (
      <div className="relative">
        <EnergyHome
          reduced={reduced}
          overlayOpen
          onLogin={() => { setOverlayAuth(true); gotoMode("signin"); }}
          onSignup={() => { setOverlayAuth(true); gotoMode("signup"); }}
        />
        <div
          className="fixed inset-0 z-[90] overflow-y-auto bg-black/70 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAuthOpen(null);
              setOverlayAuth(false);
            }
          }}
        >
          <div className="flex min-h-dvh items-center justify-center p-4 pt-20">
            <div className="w-[calc(100%-24px)] max-w-[445px] lg:max-w-[520px]" onClick={(e) => e.stopPropagation()}>
              {authPanelNode}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // P242 two-column panel layout renders UNCHANGED the moment Log In /
  // Get Started is activated (gotoMode sets authOpen).
  if (!authOpen) {
    /* P273 (owner) — the Giveaway popup NEVER shows on the public homepage
       or the auth screens: guests and the landing render without it. It is
       mounted only in the authed shell (first screen after login). */
    return (
      <EnergyHome
        reduced={reduced}
        onLogin={() => { setOverlayAuth(true); gotoMode("signin"); }}
        onSignup={() => { setOverlayAuth(true); gotoMode("signup"); }}
      />
    );
  }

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
        </motion.div>
      </div>

      {/* ================= AUTH PANEL (right) ================================ */}
      {authOpen ? (
        authPanelNode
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
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-44" style={{ background: "radial-gradient(ellipse 70% 60% at 50% 118%, rgba(219,226,234,0.22), rgba(219,226,234,0.07) 45%, transparent 70%)" }} />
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
          --primary is re-scoped to #dbe2ea inside this section only, so every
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
          {/* ================= P252 — AGenciy-INSPIRED HOMEPAGE (owner) ====
              The below-hero scroll journey recreates the reference's design
              language through InspireTrade's theme tokens: marquee → what-we-
              do → about (REAL payout aggregate) → ecosystem → process →
              platform rows → prop challenges (real formats, live pricing on
              /prop-firm) → markets strip → final CTA. Explore Platform
              smooth-scrolls to the marquee section. */}
          <div id="platform-overview" className="scroll-mt-24">
            <Marquee reduced={reduced} />
          </div>
          <div className="mx-auto max-w-6xl">
            <WhatWeDo reduced={reduced} />
            <About reduced={reduced} onSignup={() => gotoMode("signup")} />
            <Ecosystem reduced={reduced} />
            <Process reduced={reduced} />
            <PlatformRows reduced={reduced} />
            <PropPricing reduced={reduced} onSignup={() => gotoMode("signup")} />
            <MarketsStrip reduced={reduced} />
            <FinalCta reduced={reduced} onSignup={() => gotoMode("signup")} />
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
