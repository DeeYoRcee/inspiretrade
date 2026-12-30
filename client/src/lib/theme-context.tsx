import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useToast } from "@/hooks/use-toast";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { dashboardThemeAccess, type CosmeticAccess } from "@shared/cosmetics";
import { levelForXp } from "@shared/xp";

export const THEMES = ["dark", "light", "ocean", "forest", "vader", "cr7", "knight", "neon", "cosmos", "money", "f1", "snow", "rain-traffic", "silver-surfer", "porsche", "vanquished-knight", "sword-girl", "blindfold", "cs2-nuke", "liquid", "seamless", "lake", "queen", "moonlight", "campfire", "mountains", "rainy-city", "fallen-knight-hd", "liquid-glass"] as const; // P96: storm removed (owner); P143: the 3 wallpapers RETIRED from site themes (owner — they live in the profile catalog only); P146: +3 owner video themes (Blindfold, CS2 Nuke, Liquid) — every owner theme now ships its REAL video file; P150: +4 owner video themes (Seamless dark-green/black, Lake dark-gray/black, Queen magenta/black, Moonlight blue)
export type Theme = (typeof THEMES)[number];

/** P172 — unlock rules moved to shared/cosmetics.ts (owner brief): six FREE
 *  themes stay free, ten become LEVEL-reward gifts (Knight@1 … Blindfold@50),
 *  twelve remain Premium-only. Access = dashboardThemeAccess(id, {isVip, level}). */
export const FREE_THEMES: readonly Theme[] = ["dark", "light", "ocean", "forest", "vader", "snow", "liquid-glass"];

/** P77 — the Christmas theme was replaced by Snow: old saved keys (localStorage
 *  and the RTDB prefs sync) migrate silently to "snow". */
export function normalizeTheme(value: string | null): Theme | null {
  if (value === "christmas") return "snow";
  return isTheme(value) ? value : null;
}

export const THEME_LABELS: Record<Theme, string> = {
  dark: "Dark",
  "liquid-glass": "Liquid Glass",
  light: "Light",
  ocean: "Ocean",
  forest: "Forest",
  vader: "Skywalker",
  cr7: "CR7",
  knight: "Knight",
  neon: "Neon Grid",
  cosmos: "Cosmos",
  money: "Money Rain",
  f1: "Formula 1",
  snow: "Snow",
  // P143 — five owner-requested video themes (dashboard + terminal + profile)
  // P146 — owner color brief locked: Rainy Traffic brown/amber, Vanquished
  // Knight pink/black, Sword Girl blue, +3 new video themes (Blindfold
  // yellow/black, CS2 Nuke = the Snow palette + snowfall, Liquid silver)
  // P150 — owner color brief locked: Seamless dark-green/black, Lake
  // dark-gray/black, Queen magenta/black (owner let us choose), Moonlight blue
  "rain-traffic": "Rainy Traffic",
  "silver-surfer": "Silver Surfer",
  porsche: "Porsche",
  "vanquished-knight": "Vanquished Knight",
  "sword-girl": "Sword Girl",
  blindfold: "Blindfold",
  "cs2-nuke": "CS2 Nuke",
  liquid: "Liquid",
  seamless: "Seamless",
  lake: "Lake",
  queen: "Queen",
  campfire: "Campfire",
  mountains: "Mountains",
  "rainy-city": "Rainy City",
  "fallen-knight-hd": "Fallen Knight",
  moonlight: "Moonlight",
};

// P184 (owner) — the P182/P183 pointer-origin tracker existed ONLY to seed
// the spread transition; the transition is removed, so the tracker (and its
// global pointerdown listener) is gone with it.

function isTheme(value: string | null): value is Theme {
  return value !== null && THEMES.includes(value as Theme);
}

/* P322 — set by getSavedTheme() when the one-time vader→dark default
   migration fires; the RTDB sync skips its next push so the migration (a
   DEFAULT change, not a user choice) never overwrites another device's
   explicit theme in users/{uid}/prefs/theme. */
let themeMigratedFromVader = false;

function getSavedTheme(): Theme {
  try {
    // P322 (owner: "dark theme default qilib belgilansin — oldin skywalker edi
    // default/asosiy theme") — "dark" becomes the site default. "vader" was
    // the OLD default and was written to storage on every visit, so for
    // almost nobody was it an explicit choice: an existing "vader" entry that
    // was never re-confirmed by the user migrates ONCE to the new default
    // (any later explicit pick — including picking vader again — sets the
    // tj-theme-chosen flag and is respected forever).
    const saved = normalizeTheme(localStorage.getItem("tj-theme"));
    if (saved === "vader" && !localStorage.getItem("tj-theme-chosen")) {
      themeMigratedFromVader = true;
      return "dark";
    }
    return saved ?? "dark";
  } catch {
    return "dark";
  }
}

const ThemeContext = createContext<{ theme: Theme; setTheme: (theme: Theme) => void; toggleTheme: () => void; isVip: boolean; level: number; themeAccess: (t: Theme) => CosmeticAccess }>({
  theme: "dark",
  setTheme: () => {},
  toggleTheme: () => {},
  isVip: false,
  level: 0,
  themeAccess: () => ({ allowed: true, status: "free" }),
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(getSavedTheme);
  // P64R — Premium themes are gated on this flag (RTDB users/{uid}/profile):
  // isPremium/premiumPlan/ceo unlock the VIP theme set.
  const [isVip, setIsVip] = useState(false);
  // P172 — the player level drives the level-reward theme unlocks
  // (live economy/{uid}/xp listener so a fresh level-up opens its gift at once)
  const [level, setLevel] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("light", theme === "light");
    root.classList.toggle("dark", theme !== "light");
    try { localStorage.setItem("tj-theme", theme); } catch { /* Continue without persisted storage. */ }

    const colors: Record<Theme, string> = { dark: "#0a0a0f", light: "#f6f8fa", ocean: "#07131f", forest: "#0b1711", vader: "#050505", cr7: "#0a0908", knight: "#07080c", neon: "#0d0618", cosmos: "#05060f", money: "#04140d", f1: "#120404", snow: "#070d16", "rain-traffic": "#1a1206", "silver-surfer": "#070709", porsche: "#0a0a0c", "vanquished-knight": "#170208", "sword-girl": "#040a18", blindfold: "#171102", "cs2-nuke": "#070d16", liquid: "#07090d", seamless: "#05130c", lake: "#070b0e", queen: "#12030e", moonlight: "#04101d", campfire: "#160c05", mountains: "#06110b", "rainy-city": "#0d0618", "fallen-knight-hd": "#120c0a", "liquid-glass": "#09090b" }; // P157 — owner brief: orange-gray / dark-green-black / purple-black / gray-orange // P146 — owner brief: amber-brown / pink-black / blue-black / yellow-black / snow-matched / silver-black; P150: green-black / gray-black / magenta-black / blue-black
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", colors[theme]));
  }, [theme]);

  const toggleTheme = () => setTheme((current) => THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]);

  // P55 §13 — theme syncs across devices via RTDB `users/{uid}/prefs/theme`.
  // A local change always wins immediately and is pushed with an updatedAt
  // stamp; the remote value is read ONCE per login and only applied when it is
  // NEWER than the local stamp (a stale device never overwrites a newer choice).
  const setThemeSync = (t: Theme) => {
    // backstop: locked themes can never be applied — free stays free, VIP
    // needs Premium, level gifts need the level (shared/cosmetics.ts)
    if (!dashboardThemeAccess(t, { isVip, level }).allowed) return;
    if (t === theme) return;
    try {
      localStorage.setItem("tj-theme-at", String(Date.now()));
      // P322 — an explicit pick (also synced from another device) is marked
      // so the vader→dark default migration never touches it again
      localStorage.setItem("tj-theme-chosen", "1");
    } catch { /* private mode */ }
    // P184 (owner) — NO transition animation at all. The previous P182/P183
    // spread wave was still the measured freeze source on animation-heavy
    // themes, so the entire transition machinery is removed: picking a theme
    // applies the DOM swap + React state SYNCHRONOUSLY in one pass. Every
    // CSS animation and the backdrop canvas switch exactly once, on this
    // frame — nothing overlays, defers or animates the change.
    const root = document.documentElement;
    root.dataset.theme = t;
    root.classList.toggle("light", t === "light");
    root.classList.toggle("dark", t !== "light");
    setTheme(t);
  };

  useEffect(() => {
    // P322 — the migration's first theme write stays LOCAL (no RTDB push)
    const migrated = themeMigratedFromVader;
    themeMigratedFromVader = false;
    const u = auth.currentUser;
    if (!u || migrated) return;
    void import("firebase/database").then(({ getDatabase, ref, set }) => {
      void set(ref(getDatabase(), `users/${u.uid}/prefs/theme`), { theme, updatedAt: Date.now() }).catch(() => { /* offline → LS only */ });
    }).catch(() => { /* firebase unavailable */ });
  }, [theme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) return;
      void import("firebase/database").then(({ getDatabase, ref, get }) => {
        void get(ref(getDatabase(), `users/${u.uid}/prefs/theme`)).then((snap) => {
          if (!snap.exists()) return;
          const remote = snap.val() as { theme?: string; updatedAt?: number };
          const migrated = normalizeTheme(remote?.theme ?? null);
          if (!migrated) return;
          // P322 — a remote "vader" that was never re-chosen explicitly is
          // the old default too: it must not drag the migrated device back
          if (migrated === "vader" && !localStorage.getItem("tj-theme-chosen")) return;
          let localStamp = 0;
          try { localStamp = Number(localStorage.getItem("tj-theme-at") ?? 0); } catch { /* private mode */ }
          if ((remote.updatedAt ?? 0) <= localStamp) return;
          try {
            localStorage.setItem("tj-theme-at", String(remote.updatedAt ?? Date.now()));
            localStorage.setItem("tj-theme-chosen", "1");
          } catch { /* private mode */ }
          setTheme(migrated);
        }).catch(() => { /* offline → local choice stays */ });
      }).catch(() => { /* firebase unavailable */ });
    });
    return () => unsub();
  }, []);

  // P64R — Premium status for theme gating (single read per auth change;
  // cheap, and premium upgrades propagate on the next page load / re-login).
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) { setIsVip(false); return; }
      void import("firebase/database").then(({ getDatabase, ref, get }) => {
        // FIX (P64R2 user report): the premium flags live on the PROFILE node,
        // users/{uid}/profile — reading users/{uid} returned null fields, so
        // actual VIP members were being treated as free (locked themes).
        void get(ref(getDatabase(), `users/${u.uid}/profile`)).then((snap) => {
          const v = (snap.val() ?? {}) as { isPremium?: boolean; premiumPlan?: string | null; ceo?: boolean };
          setIsVip(v.isPremium === true || (typeof v.premiumPlan === "string" && v.premiumPlan.length > 0) || v.ceo === true);
        }).catch(() => { /* offline → keep last known state */ });
      }).catch(() => { /* firebase unavailable */ });
    });
    return () => unsub();
  }, []);

  // P172 — live player level (economy/{uid}/xp) so a level-up gift unlocks
  // immediately, without a reload.
  useEffect(() => {
    let offXp: (() => void) | null = null;
    const unsub = onAuthStateChanged(auth, (u) => {
      if (offXp) { offXp(); offXp = null; }
      if (!u) { setLevel(0); return; }
      void import("firebase/database").then(({ getDatabase, ref, onValue }) => {
        const xpRef = ref(getDatabase(), `economy/${u.uid}/xp`);
        offXp = onValue(xpRef, (snap) => setLevel(levelForXp(Number(snap.val() ?? 0))), () => { /* offline → keep last level */ });
      }).catch(() => { /* firebase unavailable */ });
    });
    return () => { offXp?.(); unsub(); };
  }, []);

  const themeAccess = (t: Theme): CosmeticAccess => dashboardThemeAccess(t, { isVip, level });

  return <ThemeContext.Provider value={{ theme, setTheme: setThemeSync, toggleTheme, isVip, level, themeAccess }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

/** P64R — shared behavior for locked themes on every theme picker: show a
 *  lock, and a click explains WHY it is locked instead of switching. */
export function useThemeChipGuard() {
  const { themeAccess } = useTheme();
  const { toast } = useToast();
  return (th: Theme): boolean => {
    const acc = themeAccess(th);
    if (acc.allowed) return true;
    if (acc.status === "vip") {
      toast({ title: "Premium theme", description: `${THEME_LABELS[th]} is part of Premium — unlock it on the Premium page.`, duration: 4200 });
    } else {
      toast({ title: "Level reward", description: `${THEME_LABELS[th]} unlocks as a Level ${acc.minLevel} reward — open Level rewards to see the full list.`, duration: 4200 });
    }
    return false;
  };
}
