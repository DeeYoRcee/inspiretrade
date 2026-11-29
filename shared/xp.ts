/**
 * InspireTrade Trader Level & XP progression — single source of truth.
 * Imported by the client (display) AND by the api/_src rewards dispatcher
 * (server-authoritative grants). No dependencies — safe to bundle anywhere.
 *
 * Progression design (P74 — anchor thresholds preserved verbatim from the
 * product spec; user XP data is untouched, only the curve is corrected):
 *   "Level N = X XP" means X lifetime XP are required to COMPLETE level N
 *   and advance to N+1. New traders start at level 1 with 0 XP.
 *
 *   Preserved spec anchors (cumulative XP at which each level completes):
 *     L1 = 100, L2 = 220, L3 = 360, L9 = 1620, L26 = 13280, L29 = 17420.
 *   → you become Level 2 at 100 XP, Level 3 at 220, Level 4 at 360, and
 *     Level 10 (the first RED style) exactly at the 1620 anchor.
 *
 *   Levels 1–9 complete on the spec-implied quadratic
 *     CUM(L) = 10·(L-1)·(L+8)  →  100, 220, 360, 520, 700, 900, 1120, 1360, 1620
 *   (per-level steps 100, 120, 140, …, 260). Between the later anchors the
 *   cumulative curve is a quadratic through the anchors with CONTINUOUS
 *   steps, so progression never jumps; beyond L30 the per-level step keeps
 *   growing at the L27→L30 rate, saturating at STEP_CAP to keep level 1000
 *   a long-horizon goal rather than a farm target.
 *
 * Planned reward eligibility (displayed as unlocks; no automatic payouts —
 * prop rewards require an owner review before anything is delivered):
 *   level 20  → $5,000 prop challenge reward eligibility
 *   level 100 → weekly free prop challenge rewards eligibility
 */

export const MAX_LEVEL = 1000;

/** XP step saturation — keeps L1000 a long-horizon goal (~tens of millions). */
const STEP_CAP = 50_000;

/** Spec anchors: cumulative XP at which each level completes (verbatim). */
const ANCHOR_CUM: Record<number, number> = {
  2: 100, 3: 220, 4: 360, 10: 1620, 27: 13280, 30: 17420,
};

/** One-time build of the cumulative-XP table (index = level; index 1 = 0). */
function buildCumTable(): number[] {
  const cum = new Array<number>(MAX_LEVEL + 1).fill(0);
  // L1..10: the spec-implied quadratic — reproduces 100/220/360/…/1620 exactly
  for (let L = 2; L <= 10; L++) cum[L] = 10 * (L - 1) * (L + 8);
  // L11..26: quadratic through CUM(10)=1620 with the step CONTINUING at 260
  const aA = (ANCHOR_CUM[27] - ANCHOR_CUM[10] - 260 * 17) / (17 * 17);
  for (let L = 11; L <= 26; L++) {
    const d = L - 10;
    cum[L] = Math.round(ANCHOR_CUM[10] + 260 * d + aA * d * d);
  }
  cum[27] = ANCHOR_CUM[27]; // exact anchor
  // L28..29: quadratic with the step continuing from the L26→27 advance
  const s26 = ANCHOR_CUM[27] - cum[26];
  const aB = (ANCHOR_CUM[30] - ANCHOR_CUM[27] - 3 * s26) / (1 + 2 + 3);
  for (let L = 28; L <= 29; L++) {
    const d = L - 27;
    cum[L] = Math.round(ANCHOR_CUM[27] + s26 * d + aB * d * d);
  }
  cum[30] = ANCHOR_CUM[30]; // exact anchor
  // L31..1000: the per-level step keeps growing at the L27→L30 rate (2·aB),
  // saturating at STEP_CAP
  let s = cum[30] - cum[29];
  for (let L = 31; L <= MAX_LEVEL; L++) {
    s = Math.min(STEP_CAP, s + 2 * aB);
    cum[L] = cum[L - 1] + Math.max(1, Math.round(s));
  }
  return cum;
}

/** Cumulative XP required to REACH level L (CUM[1] = 0 — everyone starts at level 1). */
const CUM_TABLE = buildCumTable();

/** XP required to advance FROM level `level` TO level+1 (level 1..MAX_LEVEL-1). */
export function xpForNextLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return l >= MAX_LEVEL ? 0 : CUM_TABLE[l + 1] - CUM_TABLE[l];
}

/** Cumulative XP needed to REACH `level` from the start (levelForXp(0) === 1). */
export function totalXpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return CUM_TABLE[l];
}

/** Authoritative level for a lifetime XP total. */
export function levelForXp(xp: number): number {
  const x = Math.max(0, Math.floor(xp));
  let lo = 1;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi + 1) / 2);
    if (CUM_TABLE[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Visual progression bands. Levels 1–9 use the white/basic style; level 10
 * introduces the red style (exactly at the spec's 1620 XP anchor); higher
 * tiers keep the planned escalation.
 */
export interface LevelStyle {
  id: string;
  name: string;
  /** tailwind-safe text/border color (hex) used for the badge */
  color: string;
  minLevel: number;
}

export const LEVEL_STYLES: LevelStyle[] = [
  { id: "white", name: "Rookie", color: "#e2e8f0", minLevel: 1 },
  { id: "red", name: "Red Trader", color: "#ef4444", minLevel: 10 },
  { id: "amber", name: "Gold Trader", color: "#f59e0b", minLevel: 25 },
  { id: "violet", name: "Elite", color: "#a855f7", minLevel: 50 },
  { id: "cyan", name: "Legend", color: "#22d3ee", minLevel: 100 },
  { id: "black", name: "Mythic", color: "#fbbf24", minLevel: 500 },
];

export function levelStyleFor(level: number): LevelStyle {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  let style = LEVEL_STYLES[0];
  for (const s of LEVEL_STYLES) if (l >= s.minLevel) style = s;
  return style;
}

/** Planned reward eligibility gates (display-only unlocks, no auto payouts). */
export const PROP_REWARD_LEVEL = 20; // $5,000 prop account reward eligibility
export const WEEKLY_PROP_LEVEL = 100; // weekly free prop rewards eligibility

/**
 * Server-side XP rules (enforced in api/_src/rewards — clients cannot write
 * XP: `economy` is server-only in database.rules.json). Daily caps prevent
 * farming; per-activity reference ids prevent duplicate claims. Journal XP
 * rewards DOCUMENTING trades, never trade volume — no overtrading incentive.
 */
export const XP_RULES = {
  journal: { xp: 15, dailyCap: 10 }, // per journal entry (trade documented)
  replay: { xp: 20, dailyCap: 5 }, // per finished replay session
  backtest: { xp: 20, dailyCap: 5 }, // per saved backtest
  dailyClaim: { xp: 25 }, // granted with the daily reward claim (idempotent per day)
  weeklyBonus: { xp: 100, minDays: 5 }, // ≥5 distinct days with journal XP this week
} as const;

export type XpSource = "journal" | "replay" | "backtest" | "daily" | "weekly";

// ---------------------------------------------------------------------------
// Level rewards roadmap (P74)
// ---------------------------------------------------------------------------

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
  kind: "badge" | "prop_eligibility" | "weekly_prop_eligibility";
  /** i18n key of the human-readable label */
  labelKey: string;
  /** cosmetic badges are granted automatically on level-up; prop rewards need owner review */
  autoGrant: boolean;
}

/**
 * The reward roadmap. Cosmetic badges are auto-granted by the server inside
 * the XP transaction. Prop rewards NEVER pay out automatically — the user
 * REQUESTS them once eligible, the request lands in `rewardRequests/{id}`
 * (audit trail) with status "pending_review", and only the owner's admin
 * review moves it to approved/rejected/delivered.
 */
export const LEVEL_REWARDS: LevelRewardDef[] = [
  { id: "badge_rookie", level: 3, kind: "badge", labelKey: "rewardBadgeRookie", autoGrant: true },
  { id: "badge_consistent", level: 7, kind: "badge", labelKey: "rewardBadgeConsistent", autoGrant: true },
  { id: "prop5000", level: 20, kind: "prop_eligibility", labelKey: "rewardProp5000", autoGrant: false },
  { id: "badge_veteran", level: 40, kind: "badge", labelKey: "rewardBadgeVeteran", autoGrant: true },
  { id: "badge_elite", level: 75, kind: "badge", labelKey: "rewardBadgeElite", autoGrant: true },
  { id: "prop_weekly", level: 100, kind: "weekly_prop_eligibility", labelKey: "rewardPropWeekly", autoGrant: false },
];

/** Badge-type rewards (auto-granted, cosmetic). */
export const BADGE_REWARDS = LEVEL_REWARDS.filter((r) => r.kind === "badge");

/** Prop-type rewards (request → owner review → delivered). */
export const PROP_REWARDS = LEVEL_REWARDS.filter((r) => r.kind !== "badge");

export function levelRewardById(id: string): LevelRewardDef | undefined {
  return LEVEL_REWARDS.find((r) => r.id === id);
}
