#!/usr/bin/env python3
"""P258/P259 wave 1: VIP claimed color, combine to bottom, stat card borders,
magnetic header buttons, PropFirm water tabs, session tracker entrance."""

def edit(path, fn, must=True):
    s = open(path).read()
    s2 = fn(s)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ---------- 1. VIP claimed button -> site primary (same as Daily Reward) ----------
def vip(s):
    old = '''                    className={cn("w-full justify-center rounded-xl font-semibold",
                      claimedToday
                        ? "cursor-default border border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                        : "bg-emerald-500 text-black hover:bg-emerald-400")}'''
    assert old in s, "vip classes"
    s = s.replace(old, '''                    className={cn("w-full justify-center rounded-xl font-semibold",
                      /* P260 — claimed state uses the site primary, identical to
                         the Daily Reward button (no more green) */
                      claimedToday
                        ? "bg-primary text-primary-foreground"
                        : "bg-emerald-500 text-black hover:bg-emerald-400")}''', 1)
    return s
edit("client/src/pages/RewardsPage.tsx", vip)

# ---------- 2. Combine block back to the BOTTOM ----------
def combine(s):
    block = '''          <div className="flex flex-col items-center gap-2">
            <Button
              size="lg"
              className="w-full max-w-md rounded-xl bg-amber-500 font-semibold text-black hover:bg-amber-400"
              disabled={!canCombine || combineMutation.isPending}
              onClick={() => setCombineConfirm("inspire")}
            >
              <Lock className="mr-2 h-5 w-5" />{t("combineButton")}
            </Button>
            <p className="text-xs text-muted-foreground">
              {canCombine ? t("combineReady") : t("missingFragmentsHint")}
            </p>
          </div>
'''
    assert s.count(block) == 1, "combine block"
    s = s.replace(block, "", 1)
    # collection card's CardContent: the SECOND space-y-5 one (first = Cases)
    i = s.index('<CardContent className="space-y-5">')
    j = s.index('<CardContent className="space-y-5">', i + 10)
    k = s.index("</CardContent>", j)
    s = s[:k] + block + s[k:]
    return s
edit("client/src/pages/RewardsPage.tsx", combine)

# ---------- 3. Community Stats + Total Paid Out borders -> stat-card style ----------
def borders(s):
    s = s.replace('<Card className="bg-card/[0.08] border-primary/20">',
                  '<Card className="rounded-2xl border border-border/25 bg-card/[0.08]">', 1)
    return s
edit("client/src/pages/Dashboard.tsx", borders)

def borders2(s):
    s = s.replace('rounded-2xl border border-primary/20 bg-card/[0.08] h-full flex flex-col justify-center p-5 relative overflow-hidden p149-size-panel',
                  'rounded-2xl border border-border/25 bg-card/[0.08] h-full flex flex-col justify-center p-5 relative overflow-hidden p149-size-panel', 1)
    return s
edit("client/src/components/PayoutCounter.tsx", borders2)

# ---------- 4. Magnetic Login / Get Started ----------
def magnetic(s):
    if "function Magnetic" in s:
        return s
    # component before Header
    s = s.replace("function Header({ reduced, onLogin, onSignup }: Props) {",
'''/* P260 — magnetic buttons: Login / Get Started are gently pulled toward the
   cursor (transform-only, clamped, springs back on leave). Pointer-fine +
   motion-safe devices only; zero re-renders. */
function Magnetic({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const host = el.parentElement;
    if (!host) return;
    const move = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const dx = Math.max(-10, Math.min(10, (e.clientX - (r.left + r.width / 2)) * 0.22));
      const dy = Math.max(-8, Math.min(8, (e.clientY - (r.top + r.height / 2)) * 0.22));
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const reset = () => { el.style.transform = ""; };
    host.addEventListener("mousemove", move, { passive: true });
    host.addEventListener("mouseleave", reset);
    return () => { host.removeEventListener("mousemove", move); host.removeEventListener("mouseleave", reset); el.style.transform = ""; };
  }, []);
  return <span ref={ref} className="inline-block will-change-transform transition-transform duration-300 ease-out">{children}</span>;
}

function Header({ reduced, onLogin, onSignup }: Props) {''', 1)
    old = '''        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* P260 — mobile: both buttons compact in the top-right, no hamburger */}
          <InvertGhost onClick={onLogin} className="px-3.5 text-xs sm:px-5 sm:text-sm">Login</InvertGhost>
          <InvertPill onClick={onSignup} className="px-3.5 text-xs sm:px-5 sm:text-sm">Get Started</InvertPill>
        </div>'''
    assert old in s, "header buttons"
    s = s.replace(old, '''        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* P260 — mobile: both buttons compact in the top-right, no hamburger */}
          <Magnetic>
            <InvertGhost onClick={onLogin} className="px-3.5 text-xs sm:px-5 sm:text-sm">Login</InvertGhost>
          </Magnetic>
          <Magnetic>
            <InvertPill onClick={onSignup} className="px-3.5 text-xs sm:px-5 sm:text-sm">Get Started</InvertPill>
          </Magnetic>
        </div>''', 1)
    return s
edit("client/src/components/landing/AgenciyClone.tsx", magnetic)

# ---------- 5. PropFirm water tabs (clone of Market water droplet) ----------
def proptabs(s):
    if "water-wobble" in s:
        return s
    # states after the tab state
    old = '''  const [tab, setTab] = useState<"custom" | "accounts" | "leaderboard">("custom");'''
    assert old in s, "pf tab state"
    s = s.replace(old, '''  const [tab, setTab] = useState<"custom" | "accounts" | "leaderboard">("custom");
  /* P260 — water droplet tab switcher (cloned from the Marketplace): a clear
     droplet flows to the active tab, springy transform-only + micro-wobble
     SVG turbulence on the droplet layer only (text stays sharp). */
  const pfTabRefs = useRef<Record<string, HTMLElement | null>>({ custom: null, accounts: null, leaderboard: null });
  const [pfDrop, setPfDrop] = useState({ x: 0, w: 0 });
  const [pfRipple, setPfRipple] = useState<{ x: number; id: number } | null>(null);
  useEffect(() => {
    const el = pfTabRefs.current[tab];
    if (el) setPfDrop({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tab]);''', 1)
    # water filter svg after the header section start
    old = '''        {/* P184 (owner) — Custom / My challenges / Rankings live in ONE'''
    assert old in s, "pf tablist"
    s = s.replace(old, '''        {pfWaterFilter}
        {/* P184 (owner) — Custom / My challenges / Rankings live in ONE''', 1)
    # replace the tablist block
    i = s.index(old)
    j = s.index("</div>", s.index("{tabs.map", i)) + len("</div>")
    s = s[:i] + '''        <div
          role="tablist"
          aria-label="Prop Firm sections"
          className="market-water relative mb-5 grid w-full max-w-full grid-cols-3 items-center gap-1 overflow-hidden rounded-full border border-white/25 p-1 shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)] backdrop-blur-[18px] sm:w-fit sm:grid-flow-col sm:grid-cols-none"
        >
          <span aria-hidden className="market-droplet" style={{ transform: `translateX(${pfDrop.x}px)`, width: pfDrop.w }} />
          {pfRipple && <span key={pfRipple.id} aria-hidden className="market-ripple" style={{ left: pfRipple.x }} onAnimationEnd={() => setPfRipple(null)} />}
          {tabs.map((item) => {
            const active = tab === item.id;
            const Icon = item.id === "custom" ? Target : item.id === "accounts" ? Wallet : Trophy;
            return (
              <button
                key={item.id}
                role="tab"
                data-state={active ? "active" : "inactive"}
                aria-selected={active}
                ref={(el) => { pfTabRefs.current[item.id] = el; }}
                onClick={(e) => {
                  setTab(item.id);
                  const r = (e.currentTarget as HTMLElement).parentElement?.getBoundingClientRect();
                  if (r) setPfRipple({ x: e.clientX - r.left, id: Date.now() });
                }}
                className="relative flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[11px] transition-colors sm:px-4 sm:text-sm"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>''' + s[j:]
    # define pfWaterFilter element before the return
    s = s.replace('''  useEffect(() => {
    const el = pfTabRefs.current[tab];
    if (el) setPfDrop({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tab]);''', '''  useEffect(() => {
    const el = pfTabRefs.current[tab];
    if (el) setPfDrop({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tab]);
  const pfWaterFilter = (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
      <filter id="water-wobble-pf" x="-20%" y="-20%" width="140%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" result="n">
          <animate attributeName="baseFrequency" values="0.9;1.05;0.9" dur="6s" repeatCount="indefinite" />
        </feTurbulence>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="5" />
      </filter>
    </svg>
  );''', 1)
    return s
edit("client/src/pages/PropFirmPage.tsx", proptabs)

# ---------- 6. Session tracker entrance: bars fill from 0 to current position ----------
def sess(s):
    if "entered" in s:
        return s
    s = s.replace('''  const { t } = useLanguage();
  const [now, setNow] = useState(() => new Date());''',
'''  const { t } = useLanguage();
  const [now, setNow] = useState(() => new Date());
  /* P260 — entrance: on page load each bar starts at 0 and fills up to the
     session's CURRENT position (rows slide in with a slight stagger). */
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    return () => cancelAnimationFrame(id);
  }, []);''', 1)
    s = s.replace('''        {sessions.map((session) => (
          <div key={session.key} className="flex items-center gap-1.5 sm:gap-3">''',
'''        {sessions.map((session, sessIdx) => (
          <div key={session.key} className="sess-enter flex items-center gap-1.5 sm:gap-3" style={{ animationDelay: `${sessIdx * 110}ms` }}>''', 1)
    s = s.replace('''                style={{ width: `${session.progress}%` }}''',
'''                style={{ width: entered ? `${session.progress}%` : "0%" }}''', 1)
    return s
edit("client/src/components/dashboard/SessionTracker.tsx", sess)
