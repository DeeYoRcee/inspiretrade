/**
 * P157 — route-chunk preloading for zero-lag navigation.
 *
 * The page transition itself is a GPU transform (P153); the only real lag
 * left is the first visit to a lazy route: the chunk fetch suspends the new
 * page and flashes the loading screen. Firing the SAME dynamic import on
 * pointerdown (thumb lands BEFORE the click commits) / hover removes that
 * gap — the module cache dedupes with React.lazy, so this costs nothing when
 * the chunk is already loaded and adds no Firebase reads.
 */
const LOADERS: { prefix: string; load: () => Promise<unknown> }[] = [
  { prefix: "/", load: () => import("@/pages/Dashboard") },
  { prefix: "/market", load: () => import("@/pages/MarketPage") },
  { prefix: "/terminal", load: () => import("@/pages/TerminalPage") },
  { prefix: "/news", load: () => import("@/pages/NewsPage") },
  { prefix: "/prop-firm", load: () => import("@/pages/PropFirmPage") },
  { prefix: "/rewards", load: () => import("@/pages/RewardsPage") },
  { prefix: "/levels", load: () => import("@/pages/LevelsPage") },
  { prefix: "/leaderboard", load: () => import("@/pages/LeaderboardPage") },
  { prefix: "/inventory", load: () => import("@/pages/InventoryPage") },
  { prefix: "/profile", load: () => import("@/pages/ProfilePage") },
  { prefix: "/partner", load: () => import("@/pages/PartnerPage") },
  { prefix: "/wallet", load: () => import("@/pages/WalletPage") },
  { prefix: "/titles", load: () => import("@/pages/TitlesPage") },
];

const fired = new Set<string>();

/** Best-prefix match; safe to call on every pointer event (deduped, no-throw). */
export function preloadRoute(path: string): void {
  let hit: { prefix: string; load: () => Promise<unknown> } | null = null;
  for (const l of LOADERS) {
    if ((path === l.prefix || path.startsWith(`${l.prefix}/`) || (l.prefix === "/" && path === "/")) && (!hit || l.prefix.length > hit.prefix.length)) {
      hit = l;
    }
  }
  if (!hit || fired.has(hit.prefix)) return;
  fired.add(hit.prefix);
  void hit.load().catch(() => { /* offline — the click path still works */ });
}
