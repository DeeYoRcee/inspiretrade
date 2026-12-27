#!/usr/bin/env python3
"""P258 wave C: news liquid-glass symbol bar (5), notification tabs redesign (6),
wallet deposit neutral colors (7)."""
import re

def edit(path, fn):
    s = open(path).read()
    s2 = fn(s)  # transform BEFORE opening for write (truncation-safe)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ================= NotificationBell.tsx =================
def bell(s):
    old_filters = s[s.index("/** P155 — the smart filters."):s.index("function CategoryIcon")]
    tabs = '''/* P259 — ONE row of underline text tabs (the round pill filters are gone).
   "All" shows everything, including the types whose pills were removed
   (challenges / wallet / rewards / community / payout live under All). */
type TabId = "all" | "trading" | "levels" | "news" | "calendar" | "system";
const TABS: { id: TabId; label: string; match: NotifCategory[] }[] = [
  { id: "all", label: "All", match: ["news", "calendar", "alert", "system", "payout", "trading", "challenges", "wallet", "rewards", "community", "levels"] },
  { id: "trading", label: "Trading", match: ["trading", "alert"] },
  { id: "levels", label: "Level", match: ["levels"] },
  { id: "news", label: "News", match: ["news"] },
  { id: "calendar", label: "Calendar", match: ["calendar"] },
  { id: "system", label: "System", match: ["system"] },
];

'''
    s = s.replace(old_filters, tabs, 1)

    s = s.replace('const [filter, setFilter] = useState<NotifCategory | "all" | "account">("all");',
                  'const [filter, setFilter] = useState<TabId>("all");', 1)

    old = '''  const filtered = useMemo(() => {
    const f = [...FILTERS, ...CONTENT_FILTERS].find((x) => x.id === filter) ?? FILTERS[0];
    return items
      .filter((n) => f.match.includes(n.category))
      .filter((n) => (prefs ? isNotifVisible(prefs, n.category, n.priority) : true));
  }, [items, filter, prefs]);'''
    assert old in s, "filtered"
    s = s.replace(old, '''  const filtered = useMemo(() => {
    const f = TABS.find((x) => x.id === filter) ?? TABS[0];
    const seenNews = new Set<string>();
    return items
      .filter((n) => f.match.includes(n.category))
      .filter((n) => (prefs ? isNotifVisible(prefs, n.category, n.priority) : true))
      .filter((n) => {
        // P259 — never show the same news item twice
        if (n.category !== "news") return true;
        const key = n.title.trim().toLowerCase();
        if (seenNews.has(key)) return false;
        seenNews.add(key);
        return true;
      });
  }, [items, filter, prefs]);''', 1)

    old = '''        {/* P155 — smart category filters */}
        <div className="flex flex-wrap gap-1 px-3 pt-2">
          {FILTERS.map((c) => (
            <button
              key={c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors",
                filter === c.id ? "bg-primary text-primary-foreground" : "bg-secondary/60 text-muted-foreground hover:text-foreground",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1 px-3 py-1.5">
          {CONTENT_FILTERS.map((c) => (
            <button
              key={c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors",
                filter === c.id ? "bg-secondary text-foreground" : "text-muted-foreground/70 hover:text-foreground",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>'''
    assert old in s, "two rows"
    s = s.replace(old, '''        {/* P259 — underline text tabs: All · Trading · Level · News · Calendar · System */}
        <div className="flex gap-4 overflow-x-auto border-b border-[#33201f] px-3 pt-1">
          {TABS.map((c) => (
            <button
              key={c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                "-mb-px whitespace-nowrap border-b-[3px] px-0.5 pb-1.5 pt-1 text-xs font-medium transition-colors",
                filter === c.id ? "border-[#ef4444] text-white" : "border-transparent text-[#b3a8a8] hover:text-white",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>''', 1)

    # item render: TP/SL badge + PnL + level chips
    old = '''            {filtered.map((n) => {
              const color = SYMBOL_COLOR[n.symbol ?? ""] ?? (n.category === "alert" ? "#fbbf24" : n.category === "wallet" || n.category === "payout" ? "#38bdf8" : n.category === "challenges" ? "#a78bfa" : n.category === "rewards" ? "#34d399" : n.category === "trading" ? "#f59e0b" : "#9ca3af");
              const critical = n.priority === "critical";'''
    assert old in s, "map head"
    s = s.replace(old, '''            {filtered.map((n) => {
              const color = SYMBOL_COLOR[n.symbol ?? ""] ?? (n.category === "alert" ? "#fbbf24" : n.category === "wallet" || n.category === "payout" ? "#38bdf8" : n.category === "challenges" ? "#a78bfa" : n.category === "rewards" ? "#34d399" : n.category === "trading" ? "#f59e0b" : "#9ca3af");
              const critical = n.priority === "critical";
              // P259 — TP/SL hit badges on trading alerts
              const tpSl = n.category === "trading" || n.category === "alert"
                ? /take[\\s-]*profit|\\btp\\b/i.test(n.title) ? "TP HIT"
                  : /stop[\\s-]*loss|\\bsl\\b/i.test(n.title) ? "SL HIT"
                  : null
                : null;
              // P259 — level rewards come from the real notification body, never hardcoded
              const levelChips = n.category === "levels" && bodyFor(n)
                ? bodyFor(n).split(/[,;·|]+/).map((x) => x.trim()).filter(Boolean)
                : [];''', 1)

    old = '''                    <span className="relative mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color, backgroundColor: `${color}1f` }}>
                      <CategoryIcon category={n.category} symbol={n.symbol} />
                      {n.symbol ?? CATEGORY_LABEL[n.category] ?? n.category}
                      {critical && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-destructive" />}
                    </span>'''
    assert old in s, "badge"
    s = s.replace(old, '''                    {tpSl ? (
                      <span className="relative mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color: tpSl === "TP HIT" ? "#4ade80" : "#fca5a5", backgroundColor: tpSl === "TP HIT" ? "#22c55e26" : "#ef444426" }}>
                        {tpSl}
                        {n.symbol && <span className="font-semibold text-foreground">{n.symbol}</span>}
                      </span>
                    ) : (
                      <span className="relative mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color, backgroundColor: `${color}1f` }}>
                        <CategoryIcon category={n.category} symbol={n.symbol} />
                        {n.symbol ?? CATEGORY_LABEL[n.category] ?? n.category}
                        {critical && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-destructive" />}
                      </span>
                    )}''', 1)

    old = '''                      {bodyFor(n) && <span className="block truncate text-[10px] text-muted-foreground">{bodyFor(n)}</span>}
                      <span className="block text-[10px] text-muted-foreground">
                        {CATEGORY_LABEL[n.category] ?? n.category} · {timeAgo(n.at)}
                        {n.priority === "important" && !critical ? " · important" : critical ? " · critical" : ""}
                      </span>'''
    assert old in s, "body+meta"
    s = s.replace(old, '''                      {levelChips.length > 0 ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {levelChips.map((c, i) => (
                            <span key={i} className="rounded-full border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">{c}</span>
                          ))}
                        </span>
                      ) : (
                        bodyFor(n) && <span className="block truncate text-[10px] text-muted-foreground">{bodyFor(n)}</span>
                      )}
                      <span className="block text-[10px] text-muted-foreground">
                        {n.symbol && tpSl ? `${n.symbol} · ` : ""}
                        {CATEGORY_LABEL[n.category] ?? n.category} · {timeAgo(n.at)}
                        {n.netUsd != null && (
                          <span className={cn("font-bold", n.netUsd >= 0 ? "text-[#4ade80]" : "text-[#fca5a5]")}>
                            {" · "}{n.netUsd >= 0 ? "+" : ""}{n.netUsd.toFixed(0)}$
                          </span>
                        )}
                        {n.priority === "important" && !critical ? " · important" : critical ? " · critical" : ""}
                      </span>''', 1)
    return s

# (NotificationBell rewritten in full — P259 changes baked in)

# ================= NewsPage.tsx: liquid glass symbol bar =================
BAR = '''            {/* P259 — liquid glass symbol filter bar */}
            <div className="relative inline-block max-w-full">
              <div aria-hidden className="pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10 flex items-center justify-between opacity-70 blur-2xl">
                <span className="h-10 w-28 rounded-full bg-red-900/60" />
                <span className="h-10 w-24 rounded-full bg-purple-900/60" />
                <span className="h-10 w-24 rounded-full bg-amber-800/60" />
              </div>
              <div className="news-glass-bar relative flex gap-1 overflow-x-auto rounded-[36px] p-[7px]">
                {SYMBOLS.map((sym) => {
                  const active = filter === sym;
                  const color = SYMBOL_COLOR[sym];
                  return (
                    <button
                      key={sym}
                      onClick={() => { setFilter(sym); setLimit(30); }}
                      aria-pressed={active}
                      className={cn(
                        "flex h-[52px] min-w-fit shrink-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[26px] text-[13px] font-bold text-white transition-colors",
                        !active && "hover:bg-white/10",
                      )}
                      style={active ? { backgroundColor: `${color}33`, boxShadow: `inset 0 1px 1px rgba(255,255,255,.75), inset 0 -2px 6px ${color}73, 0 4px 16px ${color}59` } : undefined}
                    >
                      <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full">{SYMBOL_ICONS[sym]}</span>
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>'''

ICONS = '''/* P259 — inline SVG symbol icons (no external images) */
const SYMBOL_ICONS: Record<string, React.ReactNode> = {
  XAUUSD: (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#3a2a08" />
      <rect x="7" y="17" width="4.5" height="8" rx="1" fill="#f59e0b" />
      <rect x="13.75" y="12" width="4.5" height="13" rx="1" fill="#fbbf24" />
      <rect x="20.5" y="7.5" width="4.5" height="17.5" rx="1" fill="#f59e0b" />
    </svg>
  ),
  EURUSD: (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#1e3a8a" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <path
          key={a}
          d="M0 -2.2 L0.65 -0.9 1.95 -0.9 0.95 0.1 1.3 1.5 0 0.7 -1.3 1.5 -0.95 0.1 -1.95 -0.9 -0.65 -0.9 Z"
          fill="#facc15"
          transform={`translate(16 16) rotate(${a}) translate(0 -7.5)`}
        />
      ))}
    </svg>
  ),
  GBPUSD: (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <clipPath id="gbp-c"><circle cx="16" cy="16" r="16" /></clipPath>
      <g clipPath="url(#gbp-c)">
        <rect width="32" height="32" fill="#1e3a8a" />
        <path d="M0 0 L32 32 M32 0 L0 32" stroke="#ffffff" strokeWidth="5" />
        <path d="M0 0 L32 32 M32 0 L0 32" stroke="#dc2626" strokeWidth="2" />
        <path d="M16 0 V32 M0 16 H32" stroke="#ffffff" strokeWidth="7" />
        <path d="M16 0 V32 M0 16 H32" stroke="#dc2626" strokeWidth="4" />
      </g>
    </svg>
  ),
  NASDAQ: (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#052e1b" />
      <rect x="7" y="18" width="3.6" height="7" rx="0.8" fill="#34d399" />
      <rect x="12.2" y="15" width="3.6" height="10" rx="0.8" fill="#34d399" />
      <rect x="17.4" y="12" width="3.6" height="13" rx="0.8" fill="#34d399" />
      <rect x="22.6" y="9" width="3.6" height="16" rx="0.8" fill="#34d399" />
      <path d="M6 13 L13 8.5 L19 11 L26 5.5" fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  USD: (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#0f3d3a" />
      <text x="16" y="22.5" textAnchor="middle" fontSize="17" fontWeight="800" fill="#ffffff" fontFamily="inherit">$</text>
    </svg>
  ),
  BTC: (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#c2410c" />
      <text x="16" y="22.5" textAnchor="middle" fontSize="16" fontWeight="800" fill="#ffffff" fontFamily="inherit">₿</text>
    </svg>
  ),
};
'''

def news(s):
    if "news-glass-bar" in s:
        return s  # already applied
    # remove the old chip row, insert the bar + icons module
    old = s[s.index("        {/* symbol filter chips — every chip keeps its symbol color; the"):s.index("        </div>\n      </CardHeader>")]
    s = s.replace(old, BAR + "\n", 1)
    anchor = "function MarketNewsPanel()"
    assert anchor in s, "anchor"
    s = s.replace(anchor, ICONS + "\n" + anchor, 1)
    if "const cn" in s or 'from "@/lib/utils"' in s:
        pass
    assert 'import { cn }' in s or "cn(" in s
    return s

edit("client/src/pages/NewsPage.tsx", news)

# ================= WalletPage.tsx: neutral deposit colors =================
def wallet(s):
    assert 'rounded-xl border border-emerald-500/40 bg-emerald-500/10' in s  # sanity
    rep = [
        ('className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3"',
         'className="space-y-2 rounded-xl border border-border bg-card/40 p-3"'),
        ('"border-emerald-400/60 bg-emerald-500/15 text-emerald-100 shadow-[0_0_18px_-6px] shadow-emerald-500/50"',
         '"border-primary/60 bg-primary/15 text-foreground"'),
        ('"border-sky-400/60 bg-sky-500/15 text-sky-100 shadow-[0_0_18px_-6px] shadow-sky-500/50"',
         '"border-primary/60 bg-primary/15 text-foreground"'),
        ('h-11 shrink-0 rounded-xl bg-emerald-600 font-semibold text-white hover:bg-emerald-500',
         'h-11 shrink-0 rounded-xl font-semibold'),
    ]
    for old, new in rep:
        n = s.count(old)
        assert n >= 1, "wallet missing: " + old[:60]
        s = s.replace(old, new)
    s = re.sub(r'text-emerald-300(?=")', 'text-muted-foreground', s)
    s = s.replace('text-emerald-400"', 'text-foreground"', 2)
    return s

edit("client/src/pages/WalletPage.tsx", wallet)

# ================= index.css: news glass bar =================
s = open("client/src/index.css").read()
CSS = '''

/* ================= P259 — News liquid-glass symbol filter bar ================= */
.news-glass-bar {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.04) 50%, rgba(255, 255, 255, 0.09));
  -webkit-backdrop-filter: blur(18px) saturate(180%);
  backdrop-filter: blur(18px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.55),
    inset 0 -1px 2px rgba(255, 255, 255, 0.20),
    0 12px 32px rgba(0, 0, 0, 0.55);
  scrollbar-width: none;
}
.news-glass-bar::-webkit-scrollbar {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .news-glass-bar * {
    transition: none !important;
  }
}
'''
if ".news-glass-bar" not in s:
    open("client/src/index.css", "w").write(s + CSS)
    print("index.css OK")
