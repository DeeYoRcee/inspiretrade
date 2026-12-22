/**
 * P172 — cosmetic unlock model (owner brief, single source of truth).
 *
 * Every cosmetic item is FREE xor LEVEL xor VIP — the three sets never overlap:
 *  - FREE:   every user (a new user starts with exactly these).
 *  - LEVEL:  unlocks exactly at the listed level — the Level-rewards gifts.
 *            A VIP subscription does NOT open these (owner: level-reward items
 *            must never leak to Premium users through the VIP path).
 *  - VIP:    Premium-only (isPremium / premiumPlan / ceo).
 *
 * Cosmetic choice is a client-persisted preference (no server state), so the
 * gates live in the pickers + theme context; this module keeps the rules in
 * one place shared by all of them (and by the Level-up popup / schedule UI).
 */

export type CosmeticKind = "theme" | "profile-bg" | "terminal-bg";

export interface CosmeticGift {
  kind: CosmeticKind;
  id: string;
  label: string;
}

export type CosmeticStatus = "free" | "vip" | "level";

export interface CosmeticAccess {
  allowed: boolean;
  status: CosmeticStatus;
  /** for status "level": the level that unlocks the item */
  minLevel?: number;
}

export interface CosmeticUserState {
  isVip: boolean;
  /** player level (levelForXp(economy.xp)); 0 while unknown */
  level: number;
}

/* ------------------------------------------------------------------ */
/* Dashboard themes                                                    */
/* ------------------------------------------------------------------ */

export const FREE_DASHBOARD_THEMES: readonly string[] = ["dark", "light", "ocean", "forest", "vader", "snow"];

/** id → minimum level (Level-rewards 1-50 gifts) */
export const LEVEL_THEME_MIN: Readonly<Record<string, number>> = {
  knight: 1,
  cosmos: 2,
  "rain-traffic": 3,
  porsche: 4,
  liquid: 5,
  "silver-surfer": 10,
  campfire: 20,
  lake: 30,
  mountains: 40,
  blindfold: 50,
};

export const VIP_DASHBOARD_THEMES: readonly string[] = [
  "cr7", "neon", "money", "f1", "vanquished-knight", "sword-girl",
  "cs2-nuke", "seamless", "queen", "moonlight", "rainy-city", "fallen-knight-hd",
];

/* ------------------------------------------------------------------ */
/* Profile backgrounds (ids mirror PROFILE_BACKGROUNDS)                */
/* ------------------------------------------------------------------ */

export const FREE_PROFILE_BGS: readonly string[] = ["embers"];

export const LEVEL_PROFILE_BG_MIN: Readonly<Record<string, number>> = {
  storm: 1,
  skywalker: 2,
  "rain-traffic": 3,
  porsche: 4,
  liquid: 5,
  "silver-surfer": 10,
  campfire: 20,
  lake: 30,
  mountains: 40,
  // P217 (owner) — the 40-50 band gets its own dedicated backgrounds: the
  // three owner car wallpapers join the profile catalog at 41/42/43 and the
  // terminal video band covers 44-49 (see LEVEL_TERMINAL_BGS). 50 = Blindfold.
  lamborghini: 41,
  mercedes: 42,
  bmw: 43,
  blindfold: 50,
};

export const VIP_PROFILE_BGS: readonly string[] = [
  "f1", "vanquished-knight", "sword", "cs2-nuke", "seamless", "queen",
  "moonlight", "rainy-city", "fallen-knight-hd", "knight", "fallen-knight",
  "warrior", "rb22",
];

/* ------------------------------------------------------------------ */
/* Terminal chart backgrounds (ids mirror the pickers' `video:*` ids)  */
/* Only these are OFFERED now — legacy saved ids (video:snow/knight/   */
/* storm) still apply via PriceChart's normalizer but leave the picker.*/
/* ------------------------------------------------------------------ */

export interface TerminalBgDef {
  id: string;
  label: string;
  video: string;
}

export const LEVEL_TERMINAL_BGS: readonly (TerminalBgDef & { level: number })[] = [
  { id: "video:rain", level: 2, label: "Rain ✦", video: "/videos/rain.mp4" },
  { id: "video:rain-traffic", level: 3, label: "Rainy Traffic ✦", video: "/videos/rain-traffic.mp4" },
  { id: "video:porsche", level: 4, label: "Porsche ✦", video: "/videos/porsche-rs.mp4" },
  { id: "video:liquid", level: 5, label: "Liquid ✦", video: "/videos/liquid.mp4" },
  { id: "video:silver-surfer", level: 10, label: "Silver Surfer ✦", video: "/videos/silver-surfer.mp4" },
  { id: "video:campfire", level: 20, label: "Campfire ✦", video: "/videos/campfire.mp4" },
  { id: "video:lake", level: 30, label: "Lake ✦", video: "/videos/lake.mp4" },
  { id: "video:mountains", level: 40, label: "Mountains ✦", video: "/videos/mountains.mp4" },
  // P217 (owner) — dedicated 44-49 terminal band (unused owner video assets):
  // Gold, Aurora, Nebula, Obsidian, Frost, Quantum — one per level to 50.
  { id: "video:gold", level: 44, label: "Gold ✦", video: "/videos/gold.mp4" },
  { id: "video:aurora", level: 45, label: "Aurora ✦", video: "/videos/aurora.mp4" },
  { id: "video:nebula", level: 46, label: "Nebula ✦", video: "/videos/nebula.mp4" },
  { id: "video:obsidian", level: 47, label: "Obsidian ✦", video: "/videos/obsidian.mp4" },
  { id: "video:frost", level: 48, label: "Frost ✦", video: "/videos/frost.mp4" },
  { id: "video:quantum", level: 49, label: "Quantum ✦", video: "/videos/quantum.mp4" },
  { id: "video:blindfold", level: 50, label: "Blindfold ✦", video: "/videos/blindfold.mp4" },
];

export const VIP_TERMINAL_BGS: readonly TerminalBgDef[] = [
  { id: "video:vanquished-knight", label: "Vanquished Knight ✦", video: "/videos/knight.mp4" },
  { id: "video:sword", label: "Sword Girl ✦", video: "/videos/sword.mp4" },
  { id: "video:cs2-nuke", label: "CS2 Nuke ✦", video: "/videos/cs2-nuke.mp4" },
  { id: "video:seamless", label: "Seamless ✦", video: "/videos/seamless.mp4" },
  { id: "video:queen", label: "Queen ✦", video: "/videos/queen.mp4" },
  { id: "video:moonlight", label: "Moonlight ✦", video: "/videos/moonlight.mp4" },
  { id: "video:rainy-city", label: "Rainy City ✦", video: "/videos/rainy-city.mp4" },
  { id: "video:fallen-knight-hd", label: "Fallen Knight ✦", video: "/videos/fallen-knight-hd.mp4" },
];

export const LEVEL_TERMINAL_BG_MIN: Readonly<Record<string, number>> = Object.fromEntries(
  LEVEL_TERMINAL_BGS.map((b) => [b.id, b.level]),
);

/* ------------------------------------------------------------------ */
/* Access checks                                                       */
/* ------------------------------------------------------------------ */

function accessFor(id: string, opts: CosmeticUserState, free: readonly string[], levelMin: Readonly<Record<string, number>>, vip: readonly string[]): CosmeticAccess {
  if (free.includes(id)) return { allowed: true, status: "free" };
  const min = levelMin[id];
  if (min !== undefined) {
    // level-reward items need the LEVEL — VIP status alone never opens them
    return { allowed: opts.level >= min, status: "level", minLevel: min };
  }
  if (vip.includes(id)) return { allowed: opts.isVip, status: "vip" };
  // unknown ids (custom uploads, media:, legacy picks) stay available
  return { allowed: true, status: "free" };
}

export const dashboardThemeAccess = (id: string, opts: CosmeticUserState): CosmeticAccess =>
  accessFor(id, opts, FREE_DASHBOARD_THEMES, LEVEL_THEME_MIN, VIP_DASHBOARD_THEMES);

export const profileBgAccess = (id: string, opts: CosmeticUserState): CosmeticAccess =>
  accessFor(id, opts, FREE_PROFILE_BGS, LEVEL_PROFILE_BG_MIN, VIP_PROFILE_BGS);

/** P182 (owner) — cosmetic pickers list the user's UNLOCKED items FIRST,
 *  then the locked level-reward items (ascending minLevel), then the locked
 *  VIP items. Catalog order is preserved inside each group. Pure visual
 *  ordering — gating itself stays with the access functions (VIP status
 *  never opens a level item). */
export function sortCosmeticsUnlockedFirst<T extends string>(
  ids: readonly T[],
  access: (id: T) => CosmeticAccess,
): T[] {
  return ids
    .map((id, index) => ({ id, index, a: access(id) }))
    .sort((x, y) => {
      const rank = (a: { a: CosmeticAccess }) => (!a.a.allowed ? (a.a.status === "level" ? 1 : 2) : 0);
      const rx = rank(x), ry = rank(y);
      if (rx !== ry) return rx - ry;
      if (rx === 1) return (x.a.minLevel ?? 0) - (y.a.minLevel ?? 0); // locked level items: nearest first
      return x.index - y.index; // catalog order inside a group
    })
    .map((e) => e.id);
}

export const terminalBgAccess = (id: string, opts: CosmeticUserState): CosmeticAccess =>
  accessFor(id, opts, [], LEVEL_TERMINAL_BG_MIN, VIP_TERMINAL_BGS.map((b) => b.id));

/* ------------------------------------------------------------------ */
/* Level-rewards gift table (Level-up popup + Levels page schedule)    */
/* ------------------------------------------------------------------ */

export const COSMETIC_GIFTS_BY_LEVEL: Readonly<Record<number, readonly CosmeticGift[]>> = {
  1: [
    { kind: "theme", id: "knight", label: "Knight theme" },
    { kind: "profile-bg", id: "storm", label: "Storm profile background" },
  ],
  2: [
    { kind: "theme", id: "cosmos", label: "Cosmos theme" },
    { kind: "profile-bg", id: "skywalker", label: "Skywalker profile background" },
    { kind: "terminal-bg", id: "video:rain", label: "Rain terminal background" },
  ],
  3: [
    { kind: "theme", id: "rain-traffic", label: "Rainy Traffic theme" },
    { kind: "profile-bg", id: "rain-traffic", label: "Rainy Traffic profile background" },
    { kind: "terminal-bg", id: "video:rain-traffic", label: "Rainy Traffic terminal background" },
  ],
  4: [
    { kind: "theme", id: "porsche", label: "Porsche theme" },
    { kind: "profile-bg", id: "porsche", label: "Porsche profile background" },
    { kind: "terminal-bg", id: "video:porsche", label: "Porsche terminal background" },
  ],
  5: [
    { kind: "theme", id: "liquid", label: "Liquid theme" },
    { kind: "profile-bg", id: "liquid", label: "Liquid profile background" },
    { kind: "terminal-bg", id: "video:liquid", label: "Liquid terminal background" },
  ],
  10: [
    { kind: "theme", id: "silver-surfer", label: "Silver Surfer theme" },
    { kind: "profile-bg", id: "silver-surfer", label: "Silver Surfer profile background" },
    { kind: "terminal-bg", id: "video:silver-surfer", label: "Silver Surfer terminal background" },
  ],
  20: [
    { kind: "theme", id: "campfire", label: "Campfire theme" },
    { kind: "profile-bg", id: "campfire", label: "Campfire profile background" },
    { kind: "terminal-bg", id: "video:campfire", label: "Campfire terminal background" },
  ],
  30: [
    { kind: "theme", id: "lake", label: "Lake theme" },
    { kind: "profile-bg", id: "lake", label: "Lake profile background" },
    { kind: "terminal-bg", id: "video:lake", label: "Lake terminal background" },
  ],
  40: [
    { kind: "theme", id: "mountains", label: "Mountains theme" },
    { kind: "profile-bg", id: "mountains", label: "Mountains profile background" },
    { kind: "terminal-bg", id: "video:mountains", label: "Mountains terminal background" },
  ],
  // P217 (owner) — every level 41-49 carries its own dedicated background:
  // 41-43 = the owner car wallpapers (profile), 44-49 = the owner video
  // assets (terminal). Gating tables live above (LEVEL_PROFILE_BG_MIN /
  // LEVEL_TERMINAL_BGS).
  41: [{ kind: "profile-bg", id: "lamborghini", label: "Lamborghini profile background" }],
  42: [{ kind: "profile-bg", id: "mercedes", label: "Mercedes profile background" }],
  43: [{ kind: "profile-bg", id: "bmw", label: "BMW profile background" }],
  44: [{ kind: "terminal-bg", id: "video:gold", label: "Gold terminal background" }],
  45: [{ kind: "terminal-bg", id: "video:aurora", label: "Aurora terminal background" }],
  46: [{ kind: "terminal-bg", id: "video:nebula", label: "Nebula terminal background" }],
  47: [{ kind: "terminal-bg", id: "video:obsidian", label: "Obsidian terminal background" }],
  48: [{ kind: "terminal-bg", id: "video:frost", label: "Frost terminal background" }],
  49: [{ kind: "terminal-bg", id: "video:quantum", label: "Quantum terminal background" }],
  50: [
    { kind: "theme", id: "blindfold", label: "Blindfold theme" },
    { kind: "profile-bg", id: "blindfold", label: "Blindfold profile background" },
    { kind: "terminal-bg", id: "video:blindfold", label: "Blindfold terminal background" },
  ],
};

export const cosmeticsForLevel = (level: number): readonly CosmeticGift[] =>
  COSMETIC_GIFTS_BY_LEVEL[level] ?? [];
