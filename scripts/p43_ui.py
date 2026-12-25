#!/usr/bin/env python3
"""P43 — UI tasks: (1) fragment number font (Orbitron), (2) music mini view
hides transparency/seek/volume, (3) demo account buttons → one dropdown,
(6) Analytics removed from the terminal, (7) live terminal follows the site
theme via data-term (chart canvas stays dark)."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            if new in s:
                print(f"SKIP[{path}]: already patched")
                continue
            print(f"FAIL[{path}]: anchor missing:\n{old[:240]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

import re

# ---- 1) Orbitron numeric display font --------------------------------------
patch("client/index.html", [(
    'family=Outfit:wght@100..900&display=swap',
    'family=Outfit:wght@100..900&family=Orbitron:wght@500..900&display=swap')], "font link")

patch("client/src/index.css", [
    ("--font-mono: 'JetBrains Mono', monospace;",
     "--font-mono: 'JetBrains Mono', monospace;\n    --font-numeric: 'Orbitron', 'JetBrains Mono', monospace;"),
    (".font-number { font-family: var(--font-mono); }",
     ".font-number { font-family: var(--font-mono); }\n  /* P42 — fragment collection numbers get their own display face */\n  .font-numeric { font-family: var(--font-numeric); letter-spacing: 0.08em; }"),
], "font vars")

# fragment card: "5k$ 1" → muted prefix + Orbitron number
patch("client/src/components/rewards/FragmentCard.tsx", [
    ("""  const fragment = useMemo<FragmentDef>(() => getFragment(fragmentId) || FRAGMENTS_FALLBACK, [fragmentId]);
  const meta = RARITY_META[fragment.rarity];""",
     """  const fragment = useMemo<FragmentDef>(() => getFragment(fragmentId) || FRAGMENTS_FALLBACK, [fragmentId]);
  const meta = RARITY_META[fragment.rarity];
  // P42 — "5k$ 1" → the set prefix stays quiet, the NUMBER gets the display face
  const nameMatch = useMemo(() => fragment.name.match(/^(.+?\\$)\\s*(\\d+)$/), [fragment.name]);"""),
    ("""      <p className="text-sm font-semibold leading-tight text-foreground">{fragment.name}</p>""",
     """      <p className="mt-1 leading-tight">
        <span className="text-sm font-semibold text-muted-foreground">{nameMatch ? nameMatch[1] : fragment.name}</span>
        {nameMatch && <span className="font-numeric ml-1 text-2xl font-black text-foreground">{nameMatch[2]}</span>}
      </p>"""),
], "fragment number font")

# ---- 2) music mini view: hide seek / volume / transparency -----------------
patch("client/src/components/music/MusicPlayer.tsx", [
    ("""            {track && (
              <div className="px-3 pb-2.5">
                <input
                  type="range" min={0} max={1000} step={1} value={Math.round(seekFrac * 1000)}
                  onChange={(e) => seek(Number(e.target.value) / 1000)}
                  className="h-1 w-full cursor-pointer accent-primary"
                  title="Seek"
                />
                <div className="mb-1.5 flex justify-between text-[10px] tabular-nums text-muted-foreground">
                  <span>{fmt(cur)}</span>
                  <span>{fmt(dur)}</span>
                </div>""",
     """            {track && (
              <div className="px-3 pb-2.5">
                {/* seek — wide view only: the mini card stays compact */}
                {wide && (
                <>
                <input
                  type="range" min={0} max={1000} step={1} value={Math.round(seekFrac * 1000)}
                  onChange={(e) => seek(Number(e.target.value) / 1000)}
                  className="h-1 w-full cursor-pointer accent-primary"
                  title="Seek"
                />
                <div className="mb-1.5 flex justify-between text-[10px] tabular-nums text-muted-foreground">
                  <span>{fmt(cur)}</span>
                  <span>{fmt(dur)}</span>
                </div>
                </>}"""),
    ("""                {/* volume */}
                <div className="mt-2 flex items-center gap-1.5">""",
     """                {/* volume — wide only */}
                {wide && (
                <div className="mt-2 flex items-center gap-1.5">"""),
    ("""                {/* panel transparency — lower % = more see-through */}
                <div className="mt-1.5 flex items-center gap-1.5">""",
     """                )}
                {/* panel transparency — WIDE ONLY: nothing but the controls
                    shows while minimized (user request) */}
                {wide && (
                <div className="mt-1.5 flex items-center gap-1.5">"""),
    ("""                  <span className="w-8 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground">{Math.round(prefs.opacity * 100)}%</span>
                </div>
              </div>
            )}""",
     """                  <span className="w-8 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground">{Math.round(prefs.opacity * 100)}%</span>
                </div>
                )}
              </div>
            )}"""),
], "music mini")

# ---- 3) demo account buttons → one compact dropdown ------------------------
patch("client/src/pages/TerminalPage.tsx", [
    ("""      <div className="ml-auto flex items-center gap-1.5">
        {liveOnly && (
          <>
            <Button variant="outline" size="icon" onClick={onNewAccount} title="New DEMO / challenge account">
              <Plus className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={onRefresh} disabled={busy} title="Refresh account">
              <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="icon" disabled={busy || !account} title="Reset account to starting balance">
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset account?</AlertDialogTitle>
                  <AlertDialogDescription>
                    All open positions, orders and history of “{account?.label}” are wiped and the balance
                    goes back to its starting amount. A failed challenge returns to Active status.
                    This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={onReset}>Reset</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>""",
     """      <div className="ml-auto flex items-center gap-1.5">
        {liveOnly && (
          <>
            {/* P42 — the three account actions collapsed into ONE menu button:
                same power, half the toolbar space, a single consistent style */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" title="Account actions — new demo / refresh / reset">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={onNewAccount}>
                  <Plus className="mr-2 h-4 w-4" /> New DEMO / challenge account
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onRefresh} disabled={busy}>
                  <RefreshCw className={cn("mr-2 h-4 w-4", busy && "animate-spin")} /> Refresh account
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={busy || !account}
                  onSelect={(e) => { e.preventDefault(); setResetOpen(true); }}
                >
                  <RotateCcw className="mr-2 h-4 w-4" /> Reset account…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset account?</AlertDialogTitle>
                  <AlertDialogDescription>
                    All open positions, orders and history of “{account?.label}” are wiped and the balance
                    goes back to its starting amount. A failed challenge returns to Active status.
                    This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={onReset}>Reset</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>"""),
], "account dropdown")

# Toolbar needs the reset dialog state + the dropdown import
s = open("client/src/pages/TerminalPage.tsx").read()
anchor = "  const money = (v: number) => v.toLocaleString(\"en-US\", { minimumFractionDigits: 2, maximumFractionDigits: 2 });"
assert anchor in s, "Toolbar money helper missing"
s = s.replace(anchor, "  const [resetOpen, setResetOpen] = useState(false);\n" + anchor, 1)
if 'from "@/components/ui/dropdown-menu"' not in s:
    s = s.replace('import {\n', 'import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";\nimport { MoreVertical } from "lucide-react";\nimport {\n', 1)
open("client/src/pages/TerminalPage.tsx", "w").write(s)
print("OK TerminalPage toolbar state + imports")

# ---- 6) Analytics removed ---------------------------------------------------
s = open("client/src/pages/TerminalPage.tsx").read()
pairs = [
    ('import AnalyticsWorkspace from "@/components/terminal/AnalyticsWorkspace";\n', ""),
    ('type TerminalMode = "live" | "replay" | "backtest" | "analytics" | "calendar" | "news";',
     'type TerminalMode = "live" | "replay" | "backtest" | "calendar" | "news";'),
    ('  { id: "analytics", label: "Analytics" },\n', ""),
    ('  if (mode === "backtest" || mode === "analytics" || mode === "calendar" || mode === "news") {',
     '  if (mode === "backtest" || mode === "calendar" || mode === "news") {'),
    ('          {mode === "backtest" && <BacktestWorkspace />}\n          {mode === "analytics" && <AnalyticsWorkspace />}\n',
     '          {mode === "backtest" && <BacktestWorkspace />}\n'),
]
for old, new in pairs:
    assert old in s, f"analytics anchor missing: {old[:80]}"
    s = s.replace(old, new, 1)
# a persisted "analytics" mode must not brick the terminal on load
m = re.search(r"const \[mode, setMode\] = useState<TerminalMode>\(([^;]+)\);", s)
assert m, "mode init not found"
print("mode init:", m.group(1)[:120])
if "MODES.some" not in m.group(1):
    inner = m.group(1)
    new_inner = '(() => { const saved = localStorage.getItem(MODE_KEY) as TerminalMode | null; return saved && MODES.some((mm) => mm.id === saved) ? saved : "live"; })()'
    s = s[:m.start(1)] + new_inner + s[m.end(1):]
open("client/src/pages/TerminalPage.tsx", "w").write(s)
print("OK analytics removed + mode guard")

import subprocess
r = subprocess.run(["rm", "client/src/components/terminal/AnalyticsWorkspace.tsx"])
assert r.returncode == 0
print("OK AnalyticsWorkspace.tsx deleted")

# ---- 7) live terminal follows the site theme (chart stays dark) ------------
patch("client/src/pages/TerminalPage.tsx", [(
    '''  return (
    <div className="flex h-[calc(100dvh-4.25rem)] min-h-[640px] flex-col gap-2 p-2">
      <Toolbar''',
     '''  return (
    /* P42 — data-term opts the LIVE terminal into the theme remap: panel
       chrome follows the site theme, while the chart canvas keeps its own
       dark background (the [data-chart-dark] subtree is excluded in CSS) */
    <div data-term="1" className="flex h-[calc(100dvh-4.25rem)] min-h-[640px] flex-col gap-2 p-2">
      <Toolbar''')], "data-term live")
