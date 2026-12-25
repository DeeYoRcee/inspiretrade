#!/usr/bin/env python3
"""P44 — global chart settings (candle colors, chart type…) sync to RTDB so
the chart look survives logout/login and other devices; the settings dialog
re-syncs when the settings change outside it."""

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

# 1) persistence helpers
patch("client/src/lib/chart-persistence.ts", [(
    """/** P40 — drop this user's chart localStorage mirrors (logout hygiene). */
export function clearChartLocalCache(uid: string): void {""",
     """// ---------------------------------------------------------------------------
// P41 — the global chart look (candle colors, chart type, grid…) syncs to
// RTDB as well: it used to be localStorage-only, so a fresh browser or a
// logout/login lost the user's candle colors even though drawings survived.
// ---------------------------------------------------------------------------

const pendingChartSettingsWrites = new Map<string, ReturnType<typeof setTimeout>>();

export function saveChartSettingsCloud(uid: string, cfg: Record<string, unknown>): void {
  if (!uid) return;
  const key = `chartSettings|${uid}`;
  const prev = pendingChartSettingsWrites.get(key);
  if (prev) clearTimeout(prev);
  pendingChartSettingsWrites.set(key, setTimeout(() => {
    pendingChartSettingsWrites.delete(key);
    void set(rtdb(`users/${uid}/chartSettings`), { ...cfg, savedAt: Date.now() })
      .catch((err) => console.warn("[chart] settings save failed:", err));
  }, 500));
}

export async function loadChartSettingsCloud(uid: string): Promise<Record<string, unknown> | null> {
  try {
    const snap = await get(rtdb(`users/${uid}/chartSettings`));
    const val = snap.val() as Record<string, unknown> | null;
    return val && typeof val === "object" ? val : null;
  } catch { return null; }
}

/** P40 — drop this user's chart localStorage mirrors (logout hygiene). */
export function clearChartLocalCache(uid: string): void {""")], "cloud settings helpers")

# 2) App.tsx SettingsSync — apply the user's cloud chart look at login
patch("client/src/App.tsx", [
    ('import { setWatchlistsUser } from "@/lib/watchlists";',
     'import { setWatchlistsUser } from "@/lib/watchlists";\nimport { loadChartSettingsCloud } from "@/lib/chart-persistence";'),
    ("""    const uid = user?.uid || null;
    void setTerminalSettingsUser(uid);
    void setInstrumentSettingsUser(uid);
    void setWatchlistsUser(uid);
  }, [user?.uid]);""",
     """    const uid = user?.uid || null;
    void setTerminalSettingsUser(uid);
    void setInstrumentSettingsUser(uid);
    void setWatchlistsUser(uid);
    // P41 — restore the user's chart look (candle colors, chart type) from
    // RTDB; the LS mirror is the offline cache, the cloud copy is canonical
    if (uid) {
      void loadChartSettingsCloud(uid).then((cloud) => {
        if (!cloud || typeof cloud !== "object") return;
        const cfg: Record<string, unknown> = { ...cloud };
        delete cfg.savedAt;
        if (!Object.keys(cfg).length) return;
        try {
          const localRaw = localStorage.getItem("it_chart_settings");
          const merged = { ...(localRaw ? JSON.parse(localRaw) as Record<string, unknown> : {}), ...cfg };
          localStorage.setItem("it_chart_settings", JSON.stringify(merged));
          window.dispatchEvent(new CustomEvent("it_chart_settings_changed", { detail: merged }));
        } catch { /* private mode */ }
      });
    }
  }, [user?.uid]);"""),
], "App cloud apply")

# 3) the settings dialog: cloud write + external re-sync
patch("client/src/components/terminal/TerminalSettingsDialog.tsx", [
    ('import { useTheme, THEMES, THEME_LABELS } from "@/lib/theme-context";',
     'import { useTheme, THEMES, THEME_LABELS } from "@/lib/theme-context";\nimport { auth } from "@/lib/firebase";\nimport { saveChartSettingsCloud } from "@/lib/chart-persistence";'),
    ("""  const saveChartCfg = (patch: Partial<ChartSettings>) => {
    const next = { ...chartCfg, ...patch };
    setChartCfg(next);
    try { localStorage.setItem("it_chart_settings", JSON.stringify(next)); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent("it_chart_settings_changed", { detail: next }));
  };""",
     """  const saveChartCfg = (patch: Partial<ChartSettings>) => {
    const next = { ...chartCfg, ...patch };
    setChartCfg(next);
    try { localStorage.setItem("it_chart_settings", JSON.stringify(next)); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent("it_chart_settings_changed", { detail: next }));
    // P41 — the chart look follows the user across devices/logout
    saveChartSettingsCloud(auth.currentUser?.uid ?? "", next as unknown as Record<string, unknown>);
  };"""),
    ("""  useEffect(() => { if (open) { setInstrSymbol(symbol); setQ(""); } }, [open, symbol]);""",
     """  useEffect(() => { if (open) { setInstrSymbol(symbol); setQ(""); } }, [open, symbol]);
  // P41 — re-sync when chart settings change outside this dialog (chart
  // toolbar type switch, cloud apply at login): the mount-time snapshot used
  // to go stale and could resurrect overwritten values
  useEffect(() => {
    const onExternal = (e: Event) => {
      const detail = (e as CustomEvent).detail as ChartSettings | undefined;
      if (detail && typeof detail === "object") setChartCfg(detail);
    };
    window.addEventListener("it_chart_settings_changed", onExternal);
    return () => window.removeEventListener("it_chart_settings_changed", onExternal);
  }, []);"""),
], "settings dialog")
