/**
 * InspireTrade Trader Level & XP progression — single source of truth.
 * Imported by the client (display) AND by the api/_src dispatchers
 * (server-authoritative grants). No dependencies — safe to bundle anywhere.
 *
 * PHASE 76 progression design (user decision):
 *   A brand-new user starts at LEVEL 0 with 0 XP. 0–99 XP stays Level 0;
 *   at 100 XP the user becomes Level 1. The spec anchors are preserved
 *   verbatim as cumulative-XP thresholds:
 *     L1 = 100, L2 = 220, L3 = 360, L9 = 1620, L26 = 13280, L29 = 17420.
 *   (The Phase 74 table indexed these one level higher; Phase 76 shifts the
 *   index so level numbering matches the spec exactly — existing XP balances
 *   are untouched, only the level labels move by one.)
 *
 *   Levels 1–9 complete on the quadratic CUM(L) = 10·L·(L+9)
 *     → 100, 220, 360, 520, 700, 900, 1120, 1360, 1620
 *   (per-level steps 100, 120, 140, …, 280). Between the later anchors the
 *   cumulative curve is a quadratic through the anchors with CONTINUOUS
 *   steps; beyond L29 the per-level step keeps growing at the L26→L29 rate,
 *   saturating at STEP_CAP to keep level 1000 a long-horizon goal.
 */

import { TIER_XP_MULTIPLIER, type VipTier } from "./plan-benefits.ts";

export const MAX_LEVEL = 1000;

/** XP step saturation — keeps L1000 a long-horizon goal (~tens of millions). */
const STEP_CAP = 50_000;

/** Spec anchors: cumulative XP at which each level is REACHED (verbatim). */
const ANCHOR_CUM: Record<number, number> = {
  1: 100, 2: 220, 3: 360, 9: 1620, 26: 13280, 29: 17420,
};

/**
 * One-time build of the cumulative-XP table (index = level; index 0 = 0 XP).
 * L1..9: the spec-implied quadratic 10·L·(L+9) — reproduces 100/220/360/…/1620.
 */
function buildCumTable(): number[] {
  const cum = new Array<number>(MAX_LEVEL + 1).fill(0);
  for (let L = 1; L <= 9; L++) cum[L] = 10 * L * (L + 9);
  cum[9] = ANCHOR_CUM[9]; // exact anchor
  // L10..26: quadratic through CUM(9)=1620 with the step CONTINUING at 280
  const aA = (ANCHOR_CUM[26] - ANCHOR_CUM[9] - 280 * 17) / (17 * 17);
  for (let L = 10; L <= 26; L++) {
    const d = L - 9;
    cum[L] = Math.round(ANCHOR_CUM[9] + 280 * d + aA * d * d);
  }
  cum[26] = ANCHOR_CUM[26]; // exact anchor
  // L27..29: quadratic with the step continuing from the L25→26 advance
  const s26 = ANCHOR_CUM[26] - cum[25];
  const aB = (ANCHOR_CUM[29] - ANCHOR_CUM[26] - 3 * s26) / (1 + 2 + 3);
  for (let L = 27; L <= 29; L++) {
    const d = L - 26;
    cum[L] = Math.round(ANCHOR_CUM[26] + s26 * d + aB * d * d);
  }
  cum[29] = ANCHOR_CUM[29]; // exact anchor
  // L30..1000: the per-level step keeps growing at the L26→L29 rate (2·aB),
  // saturating at STEP_CAP
  let s = cum[29] - cum[28];
  for (let L = 30; L <= MAX_LEVEL; L++) {
    s = Math.min(STEP_CAP, s + 2 * aB);
    cum[L] = cum[L - 1] + Math.max(1, Math.round(s));
  }
  return cum;
}

/** Cumulative XP required to REACH level L (CUM[0] = 0 — everyone starts at level 0). */
const CUM_TABLE = buildCumTable();

/** XP required to advance FROM level `level` TO level+1 (level 0..MAX_LEVEL-1). */
export function xpForNextLevel(level: number): number {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return l >= MAX_LEVEL ? 0 : CUM_TABLE[l + 1] - CUM_TABLE[l];
}

/** Cumulative XP needed to REACH `level` from the start (levelForXp(0) === 0). */
export function totalXpForLevel(level: number): number {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return CUM_TABLE[l];
}

/** Authoritative level for a lifetime XP total (0 XP → level 0). */
export function levelForXp(xp: number): number {
  const x = Math.max(0, Math.floor(xp));
  let lo = 0;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi + 1) / 2);
    if (CUM_TABLE[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Visual progression bands — PHASE 104 (owner spec) — the 1000-LEVEL RANK &
 * PRESTIGE SYSTEM. One shared source of truth for every rank name, range and
 * color in the app (dashboard card, profile, public profiles, leaderboards,
 * reward pages, trader cards, server XP responses). The XP thresholds and the
 * level math above are UNCHANGED — this is purely the visual/title layer.
 *
 *   · 0–99   Foundation ranks (ten 10-level bands, exact spec names/colors)
 *   · 100    TRADING LEGEND — first prestige milestone (gold, animated badge)
 *   · 101–999 Prestige ranks (nine 100-level tiers, distinct identities)
 *   · 1000   INFINITE LEGEND — the unique ultimate rank (MAX LEVEL)
 *
 * Light fills (white/yellow/platinum/silver/gold/iridescent) carry a `text`
 * override so the LV chip's white label never washes out (P99.11 lesson).
 * `gradient` tiers render an iridescent badge background; `animated` tiers
 * get the shimmering badge treatment (reduced-motion users see static).
 */
export interface LevelStyle {
  id: string;
  name: string;
  /** tailwind-safe text/border color (hex) used for the badge */
  color: string;
  minLevel: number;
  /** inclusive upper bound of the band (spec: no gaps, no overlaps) */
  maxLevel: number;
  /** P99.11 — badge text color override for LIGHT fills; undefined = white */
  text?: string;
  /** PHASE 104 — CSS background for gradient/iridescent badges */
  gradient?: string;
  /** PHASE 104 — animated shimmer badge (TRADING LEGEND / INFINITE LEGEND) */
  animated?: boolean;
  /** PHASE 104 — band kind: foundation 0-99, the 100 milestone, prestige 101-999, ultimate 1000 */
  kind: "foundation" | "milestone" | "prestige" | "ultimate";
}

const FOUNDATION: Array<[string, string, string, number, string | undefined]> = [
  // [id, name, color, minLevel, dark-text override for light fills]
  // P188 (owner) — the 0-9 tier is just "Rookie" now
  ["rookie", "Rookie", "#f8fafc", 0, "#0f172a"],
  ["skilled", "Skilled Trader", "#ef4444", 10, undefined],
  ["elite", "Elite Trader", "#3b82f6", 20, undefined],
  ["professional", "Professional Trader", "#facc15", 30, "#1c1917"],
  ["expert", "Expert Trader", "#a855f7", 40, undefined],
  ["master", "Master Trader", "#ea580c", 50, undefined],
  ["senior", "Senior Trader", "#16a34a", 60, undefined],
  ["grandmaster", "Grandmaster Trader", "#22d3ee", 70, "#083344"],
  ["legendary", "Legendary Trader", "#ec4899", 80, undefined],
  ["eliteGrandmaster", "Elite Grandmaster", "#cbd5e1", 90, "#0f172a"],
];

const PRESTIGE: Array<[string, string, string, number, string | undefined]> = [
  ["eliteLegend", "Elite Legend", "#dc2626", 101, undefined],
  ["mythic", "Mythic Trader", "#8b5cf6", 200, undefined],
  ["immortal", "Immortal Trader", "#2e90fa", 300, undefined],
  ["supreme", "Supreme Trader", "#059669", 400, undefined],
  ["titan", "Titan Trader", "#fbbf24", 500, "#451a03"],
  ["ascendant", "Ascendant Trader", "#22d3ee", 600, "#083344"],
  ["celestial", "Celestial Trader", "#cbd5e1", 700, "#0f172a"],
  ["eternal", "Eternal Trader", "#d946ef", 800, undefined],
  // Godlike — diamond/iridescent: gradient fill, dark text keeps the label legible
  ["godlike", "Godlike Trader", "#c084fc", 900, "#1e1b4b"],
];

function buildTiers(): LevelStyle[] {
  const tiers: LevelStyle[] = [];
  for (const [id, name, color, min, text] of FOUNDATION) {
    tiers.push({ id, name, color, minLevel: min, maxLevel: min + 9, text, kind: "foundation" });
  }
  tiers.push({
    id: "tradingLegend", name: "Trading Legend", color: "#fbbf24", minLevel: 100, maxLevel: 100,
    text: "#451a03", gradient: "linear-gradient(135deg,#fde68a,#fbbf24 45%,#f59e0b)",
    animated: true, kind: "milestone",
  });
  for (const [id, name, color, min, text] of PRESTIGE) {
    // 101-199 spans 99 levels (min+98); every later tier spans exactly 100
    // (200-299 ... 900-999 = min+99) — min+99 on the FIRST tier would
    // overlap Mythic's level 200 (the 0..1000 audit caught this)
    tiers.push({ id, name, color, minLevel: min, maxLevel: min === 101 ? min + 98 : min + 99, text, kind: "prestige" });
  }
  tiers.push({
    id: "infiniteLegend", name: "Infinite Legend", color: "#fbbf24", minLevel: 1000, maxLevel: MAX_LEVEL,
    text: "#451a03",
    gradient: "linear-gradient(135deg,#ffd700,#fbbf24 25%,#f0abfc 50%,#7dd3fc 75%,#ffd700)",
    animated: true, kind: "ultimate",
  });
  return tiers;
}

export const LEVEL_STYLES: LevelStyle[] = buildTiers();

/** Every prestige boundary (the tier-entry celebrations). */
export const RANK_MILESTONES = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000] as const;

/** The spec's special-celebration subset (100 / 200 / 300 / 500 / 900 / 1000). */
export const RANK_MAJOR_MILESTONES = [100, 200, 300, 500, 900, 1000] as const;

export function levelStyleFor(level: number): LevelStyle {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  let style = LEVEL_STYLES[0];
  for (const s of LEVEL_STYLES) if (l >= s.minLevel) style = s;
  return style;
}

/** The rank ABOVE the given level's band (null at MAX LEVEL — nothing above INFINITE LEGEND). */
export function nextRankFor(level: number): LevelStyle | null {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  for (const s of LEVEL_STYLES) if (s.minLevel > l) return s;
  return null;
}

/**
 * PHASE 104 §4 — within-band progress toward the NEXT prestige tier for
 * levels 100–999 (level 150 → 50% of the way from Elite Legend to Mythic).
 * Null at the ultimate rank: nothing left to progress toward.
 */
export function prestigeProgressFor(level: number): { current: LevelStyle; next: LevelStyle; pct: number } | null {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  if (l >= MAX_LEVEL) return null;
  const current = levelStyleFor(l);
  const next = nextRankFor(l);
  if (!next) return null;
  const span = next.minLevel - current.minLevel;
  const pct = span > 0 ? Math.min(100, Math.max(0, ((l - current.minLevel) / span) * 100)) : 100;
  return { current, next, pct };
}

/** True when `level` is a rank-tier entry boundary (celebration hook). */
export function isRankMilestone(level: number): boolean {
  const l = Math.floor(level);
  return (RANK_MILESTONES as readonly number[]).includes(l);
}

/** The next milestone level (100/200/…/1000) above `level`, with its rank — null at MAX. */
export function nextMilestoneFor(level: number): { level: number; rank: LevelStyle; major: boolean } | null {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  for (const m of RANK_MILESTONES) {
    if (m > l) {
      return { level: m, rank: levelStyleFor(m), major: (RANK_MAJOR_MILESTONES as readonly number[]).includes(m) };
    }
  }
  return null;
}

/** Planned reward eligibility gates (display-only unlocks, no auto payouts). */
export const PROP_REWARD_LEVEL = 20; // $5,000 prop account reward eligibility
/** P102 — the Level-30 reward: ONE free $10,000 2-Step challenge (granted by
 *  xp-server grantFreePropLevel, marker xpGrants/freeProp30). The Rewards
 *  page chip surfaces THIS reward — the more valuable next milestone. */
export const FREE_PROP_LEVEL = 30;
export const WEEKLY_PROP_LEVEL = 100; // weekly free prop rewards eligibility

/**
 * PHASE 76 — server-side XP rules (enforced in api/_src — clients cannot
 * write XP: `economy` is server-only in database.rules.json). Per-activity
 * reference ids prevent duplicate grants; retries are idempotent.
 * PHASE 77 — journal/replay/backtest activity XP and the weekly consistency
 * bonus are RETIRED (owner decision): clients no longer claim them and the
 * dispatcher answers `action=xp` with XP_DISABLED. The XpSource union below
 * keeps the retired ids so historical economy.xpGrants / ledger rows stay
 * readable; no new grant is ever written with them.
 */
export const XP_RULES = {
  dailyClaim: { xp: 10 }, // daily login claim — +10 XP once per calendar day
  caseOpen: { inspire: 15, gold: 25, trading: 40 }, // per successful case opening
  // P188 (owner) — the FIRST successful VIP purchase now grants +2000 XP
  vipFirst: { xp: 2000 },
  referral: { xp: 20 }, // per valid completed referral (once per referred user)
} as const;

/** Prop-purchase XP by standard account size (P76 table; all challenge types). */
/** P188 (owner) — NEW PROP-PURCHASE XP TABLE: identical for ALL three
 *  challenge types (2-Step / 1-Step / Instant — the grant keys off the
 *  purchased SIZE, never the type or the price). */
export const PROP_PURCHASE_XP: Record<number, number> = {
  5000: 50,
  10000: 100,
  25000: 250,
  50000: 500,
  100000: 1000,
  200000: 2000,
  250000: 2500,
  500000: 5000,
  1000000: 10000,
};

/**
 * XP for a prop account size. Sizes outside the table get 0 — the amount is
 * never invented; the grant is audited with source "prop_xp_unlisted" so the
 * owner can define it later (documented safe fallback requiring approval).
 */
export function propXpForSize(size: number): number {
  const xp = PROP_PURCHASE_XP[Math.round(Number(size) || 0)];
  return Number.isFinite(xp) ? xp : 0;
}

/**
 * PHASE 162 (owner) — every successful PROP PURCHASE grants 1.2× the P76
 * table value (20% increase). Rounding policy, applied everywhere exactly
 * once: Math.round(base × 1.2) — half-up to the nearest integer, computed
 * from the base value in one step. All six listed sizes already yield exact
 * integers (36/60/96/180/300/480); the rounding only guards the unlisted-size
 * fallback path. NOT retroactive: historical economy.xpGrants rows and user
 * XP balances stay untouched. The multiplier deliberately does NOT apply to
 * the fragments/combine redemption reward (an in-app economy payout, not a
 * purchase) or to referrals/daily rewards/cases/tasks.
 */
export const PROP_PURCHASE_XP_MULTIPLIER = 1.2;

export function propXpForPurchase(size: number): number {
  // P253 (owner) — prop-purchase XP is now the TABLE VALUE EXACTLY
  // (+50–10,000 range: $500k → 5,000 XP, $1M → 10,000 XP). This supersedes
  // the P162 1.2× purchase multiplier for prop purchases — the owner's
  // stated amounts are final, no further multiplication. The VIP/Premium
  // TIER boost (Pro 1.2× / Pro+ 1.5× / Premium 2×) still applies once,
  // centrally in grantXpOnce, as for every other source.
  return propXpForSize(size);
}

/**
 * PHASE 174 (owner) — VIP/Premium XP boost: +50%. Every eligible XP-earning
 * activity pays 1.5× for verified VIP/Premium users (ceo / active premium
 * subscription), ordinary users keep 1.0×.
 *
 * SINGLE-SOURCE anti-double-multiplication contract: the boost is applied
 * EXACTLY ONCE per grant, in exactly TWO server-side places —
 *   1. api/_src/lib/xp-server.ts grantXpOnce() (cases, referrals, vip_first,
 *      prop purchases, fragment assembly, tasks — the central grant engine),
 *   2. api/_src/rewards/claim.ts daily-claim transaction (the daily XP rides
 *      its own atomic transaction, deliberately NOT through grantXpOnce).
 * Callers ALWAYS pass the BASE value (XP_RULES / caseXpForType /
 * propXpForPurchase — the 1.2× purchase table stays part of the base, so a
 * VIP purchase simply pays 1.2 × 1.5 of the raw table). No UI component ever
 * multiplies — the client only DISPLAYS boostedXp(base, vip) previews while
 * the server-owned economy.xp remains the single truth. Idempotency markers
 * store the boosted amount together with the applied multiplier for audit.
 */
export const VIP_XP_MULTIPLIER = 1.5;

/** Base → boosted XP in one step (half-up rounding, mirrors P162 policy). */
export function boostedXp(baseXp: number, isVip: boolean): number {
  const base = Math.max(0, Math.round(Number(baseXp) || 0));
  return isVip ? Math.round(base * VIP_XP_MULTIPLIER) : base;
}

/**
 * P183 (owner) — TIER-aware boost: Pro 1.2× / Pro+ 1.5× / Premium 2× overall
 * XP multiplier (shared/plan-benefits.ts). `tier === null` = not VIP → 1.0×.
 * The SAME single-source contract as boostedXp: applied exactly once per
 * grant inside the server-side engines (xp-server grantXpOnce + the daily
 * claim transaction); callers always pass BASE XP.
 */
export function boostedXpByTier(baseXp: number, tier: VipTier | null): number {
  const base = Math.max(0, Math.round(Number(baseXp) || 0));
  if (!tier) return base;
  return Math.round(base * TIER_XP_MULTIPLIER[tier]);
}

/** P183 (owner) — realized prop profit → base XP: 1 XP per $1 of profit. */
export const TRADE_PROFIT_XP_PER_DOLLAR = 1;

/**
 * Ledger source ids — journal/replay/backtest/weekly were retired in Phase 77:
 * historical economy.xpGrants / ledger rows keep these ids and stay readable,
 * but the dispatcher no longer grants anything under them.
 */
export type XpSource =
  | "journal"
  | "replay"
  | "backtest"
  | "daily"
  | "weekly"
  | "case"
  | "vip_first"
  | "referral"
  | "prop_purchase"
  | "fragment_assembly"
  | "task"
  | "trade_profit"
  | "premium_recurring";

// ---------------------------------------------------------------------------
// Level reward schedule (PHASE 76 — every level 1..29 grants cases once)
// ---------------------------------------------------------------------------

export interface LevelRewardBuckets {
  inspire: number;
  gold: number;
  trading: number;
}

/**
 * Reward for EACH level in the range, granted ONCE when that level is
 * reached (server-authoritative, idempotent per level). Levels beyond 39
 * return null — future schedules are announced by the owner, never invented.
 */
export function rewardsForLevel(level: number): LevelRewardBuckets | null {
  const l = Math.floor(Number(level) || 0);
  if (l >= 1 && l <= 4) return { inspire: 1, gold: 0, trading: 0 };
  if (l >= 5 && l <= 9) return { inspire: 1, gold: 1, trading: 0 };
  if (l >= 10 && l <= 14) return { inspire: 1, gold: 1, trading: 1 };
  if (l >= 15 && l <= 19) return { inspire: 2, gold: 1, trading: 1 };
  if (l >= 20 && l <= 24) return { inspire: 2, gold: 2, trading: 1 };
  if (l >= 25 && l <= 29) return { inspire: 2, gold: 2, trading: 2 };
  // PHASE 102 — levels 30-39 each grant 3 Inspire Trading cases + 3 Gold
  // cases (the owner's spec; no Trading case in this range). The $10,000
  // 2-Step prop account at level 30 is granted separately by
  // xp-server.ts grantFreePropLevel (marker xpGrants/freeProp30).
  if (l >= 30 && l <= 39) return { inspire: 3, gold: 3, trading: 0 };
  // P217 (owner) — the schedule extends to 50: levels 40-49 grant 3 of EACH
  // case type (Inspire + Gold + Trading); level 50 grants 4 of each.
  if (l >= 40 && l <= 49) return { inspire: 3, gold: 3, trading: 3 };
  if (l >= 50 && l <= 50) return { inspire: 4, gold: 4, trading: 4 };
  return null;
}

/** Highest level with a defined case reward (the scrollable list's end). */
export const REWARD_SCHEDULE_MAX_LEVEL = 50;

export type RewardStatus =
  | "locked" // level below the requirement
  | "eligible" // level reached — can be requested
  | "pending_review" // requested, waiting for owner review
  | "approved" // owner approved — delivery arranged
  | "rejected" // owner rejected
  | "delivered"; // reward handed over

export interface LevelRewardDef {
  id: string;
  level: number;
  kind: "prop_eligibility" | "weekly_prop_eligibility";
  /** i18n key of the human-readable label */
  labelKey: string;
}

/**
 * Request-based rewards (PHASE 76 — the old cosmetic badges are REMOVED from
 * the UI; case rewards are auto-granted per the schedule above). Prop rewards
 * NEVER pay out automatically — the user REQUESTS them once eligible, the
 * request lands in `rewardRequests/{id}` (audit trail) with status
 * "pending_review", and only the owner's admin review moves it forward.
 */
export const LEVEL_REWARDS: LevelRewardDef[] = [
  { id: "prop5000", level: 20, kind: "prop_eligibility", labelKey: "rewardProp5000" },
  // P172 (owner) — the prop roadmap grows: $10,000 at 30, $25,000 at 40 and
  // $50,000 at 50. The $10,000 row renders the EXISTING free-prop grant
  // (xp-server.ts grantFreePropLevel, marker xpGrants/freeProp30) — it is
  // deliberately NOT in the server's AUTO_PROP_REWARDS list to avoid a second
  // account. $25,000 and $50,000 are new one-ever auto-grants (claim.ts).
  { id: "prop10000", level: 30, kind: "prop_eligibility", labelKey: "rewardProp10k" },
  { id: "prop25000", level: 40, kind: "prop_eligibility", labelKey: "rewardProp25k" },
  { id: "prop50000", level: 50, kind: "prop_eligibility", labelKey: "rewardProp50k" },
  { id: "prop_weekly", level: 100, kind: "weekly_prop_eligibility", labelKey: "rewardPropWeekly" },
];

/** Prop-type rewards (request → owner review → delivered). */
export const PROP_REWARDS = LEVEL_REWARDS;

export function levelRewardById(id: string): LevelRewardDef | undefined {
  return LEVEL_REWARDS.find((r) => r.id === id);
}

// ---------------------------------------------------------------------------
// Level titles + frames (PHASE 76 — replaces the badge system)
// ---------------------------------------------------------------------------

export interface LevelTitleDef {
  id: string;
  level: number;
  /** display name shown in the Titles section and on profiles */
  name: string;
  /** frame id equipped together with the title (ProfileFrame variant);
   *  PHASE 112 — every milestone title now carries a level-band frame */
  frame?: string;
}

/** Title milestones — one progression family. PHASE 112: every 10-level
 *  milestone (10/20/30/40/50) now carries BOTH a title and a frame, and the
 *  frame visuals speak the milestone's LEVEL-BAND color (levelStyleFor). */
export const LEVEL_TITLES: LevelTitleDef[] = [
  { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
  { id: "contender", level: 20, name: "Contender", frame: "contender" },
  { id: "apex", level: 30, name: "Apex", frame: "apex" },
  { id: "expert", level: 40, name: "Expert", frame: "expert" },
  { id: "pro", level: 50, name: "Pro", frame: "pro" },
];

export function levelTitleById(id: string): LevelTitleDef | undefined {
  return LEVEL_TITLES.find((t) => t.id === id);
}

/** The highest title the given level has unlocked (null below level 10). */
export function unlockedTitleForLevel(level: number): LevelTitleDef | null {
  let found: LevelTitleDef | null = null;
  for (const t of LEVEL_TITLES) if (level >= t.level) found = t;
  return found;
}

/** PHASE 112 — the cosmetic milestone levels (title + frame + badge unlock
 *  together at each). Derive everything from LEVEL_TITLES: unlocks are a
 *  PURE function of the server-authoritative level, so existing users who
 *  already passed a milestone have it unlocked with no migration, unlocks
 *  can never be lost (xp never decreases) and can never be forged (the
 *  equip endpoints re-derive the level from economy.xp server-side). */
export const COSMETIC_MILESTONES: number[] = LEVEL_TITLES.map((t) => t.level);

/** Every milestone level ≤ the given level (empty below 10). */
export function milestonesUnlockedFor(level: number): number[] {
  return COSMETIC_MILESTONES.filter((m) => level >= m);
}
