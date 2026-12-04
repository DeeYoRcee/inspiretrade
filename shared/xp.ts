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
 * Visual progression bands. Level 0 uses the white/basic Rookie style; level
 * 9 introduces the red style (exactly at the spec's 1620 XP anchor); higher
 * tiers keep the planned escalation.
 */
export interface LevelStyle {
  id: string;
  name: string;
  /** tailwind-safe text/border color (hex) used for the badge */
  color: string;
  minLevel: number;
  /** P99.11 — badge text color override for LIGHT fills (white LV text washes out on amber/cyan/gold); undefined = white */
  text?: string;
}

export const LEVEL_STYLES: LevelStyle[] = [
  // P99.11 — the Rookie band (levels 0-8) was near-white (#e2e8f0); every LV
  // chip paints white text on the tier color, so the number vanished on the
  // leaderboard (owner report). Slate-500 keeps the "plain" tier identity but
  // white text on it reads (≈4.9:1); chip tints/text usages stay consistent.
  // The genuinely LIGHT fills (amber/cyan/gold) get dark badge text instead —
  // washing the fill out would erase the tier identity.
  //
  // PHASE 102 — owner-specified color TIERS (exact ranges, never a blanket
  // color): 10-19 RED, 20-29 BLUE, 30-39 YELLOW. Levels 40+ keep the
  // pre-existing progression (amber continues to 49, violet @50, cyan @100,
  // gold @500) — no new tier colors beyond the mandated blue.
  { id: "white", name: "Rookie", color: "#64748b", minLevel: 0 },
  { id: "red", name: "Red Trader", color: "#ef4444", minLevel: 10 },
  { id: "blue", name: "Blue Trader", color: "#3b82f6", minLevel: 20 },
  { id: "amber", name: "Gold Trader", color: "#f59e0b", minLevel: 30, text: "#1c1917" },
  { id: "violet", name: "Elite", color: "#a855f7", minLevel: 50 },
  { id: "cyan", name: "Legend", color: "#22d3ee", minLevel: 100, text: "#083344" },
  { id: "black", name: "Mythic", color: "#fbbf24", minLevel: 500, text: "#451a03" },
];

export function levelStyleFor(level: number): LevelStyle {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  let style = LEVEL_STYLES[0];
  for (const s of LEVEL_STYLES) if (l >= s.minLevel) style = s;
  return style;
}

/** Planned reward eligibility gates (display-only unlocks, no auto payouts). */
export const PROP_REWARD_LEVEL = 20; // $5,000 prop account reward eligibility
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
  vipFirst: { xp: 500 }, // FIRST successful VIP purchase in the lifetime
  referral: { xp: 20 }, // per valid completed referral (once per referred user)
} as const;

/** Prop-purchase XP by standard account size (P76 table; all challenge types). */
export const PROP_PURCHASE_XP: Record<number, number> = {
  5000: 30,
  10000: 50,
  25000: 80,
  50000: 150,
  100000: 250,
  200000: 400,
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
  | "fragment_assembly";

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
  return null;
}

/** Highest level with a defined case reward (the scrollable list's end). */
export const REWARD_SCHEDULE_MAX_LEVEL = 39;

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
   *  P89 — optional: a title may exist without a frame (Pro at level 50) */
  frame?: string;
}

/** Title milestones — one progression family, capped by the Pro title (P89). */
export const LEVEL_TITLES: LevelTitleDef[] = [
  { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
  { id: "contender", level: 20, name: "Contender", frame: "contender" },
  { id: "apex", level: 30, name: "Apex", frame: "apex" },
  { id: "pro", level: 50, name: "Pro" },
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
