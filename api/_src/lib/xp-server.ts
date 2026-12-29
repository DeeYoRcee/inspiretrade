/**
 * PHASE 76 — server-authoritative XP grant engine (shared by every source:
 * daily claim, case openings, first VIP purchase, referrals, prop purchases,
 * fragment assembly). Clients can never write XP (`economy` is server-only
 * in database.rules.json).
 *
 * Idempotency: every grant carries a source + a reference key; the marker is
 * stored in `economy/{uid}/xpGrants/{source}/{refKey}` and checked inside the
 * SAME atomic transaction, so a replayed request can never grant twice.
 *
 * Level rewards: when a grant crosses one or more levels, each newly reached
 * level 1..REWARD_SCHEDULE_MAX_LEVEL credits its case bundle ONCE (marker
 * `xpGrants/levelRewards/{level}`) per shared/xp.ts rewardsForLevel().
 * Request-based rewards (prop eligibility) are NOT touched here — they follow
 * the owner-review flow.
 */
import { levelForXp, XP_RULES, boostedXpByTier, propXpForSize, type XpSource } from "../../../shared/xp.ts";
import { applyLevelBundles, type LevelRewardRow } from "../../../shared/level-rewards.ts";
import {
  applyTraderPassXp,
  traderPassSeasonForDate,
  traderPassSeasonStatus,
  type TraderPassSeason,
} from "../../../shared/trader-pass.ts";
import { logLedger } from "./firebase.ts";
import { vipTierEntitlement } from "./vip.ts";
import {
  notifyPendingTraderPassLevels,
  resolveTraderPassSeason,
  traderPassEventKey,
} from "./trader-pass-xp.ts";

type Rtdb = { ref: (p: string) => any };

export interface XpGrantResult {
  granted: boolean;
  gained: number;
  xp: number;
  level: number;
  levelUp: boolean;
  levelRewards: { level: number; inspire: number; gold: number; trading: number }[];
  reason?: string;
}

/** XP for a successful case opening (P76 table; unknown type → 0, audited). */
export function caseXpForType(caseType: string): number {
  const table = XP_RULES.caseOpen as Record<string, number>;
  const xp = table[caseType];
  return Number.isFinite(xp) ? xp : 0;
}

/**
 * Idempotent XP grant. `refKey` must uniquely identify the real-world action
 * (order id, claim id, referred uid, day id, payment reference...).
 */
/** P192 R7 (owner) — the VIP initial XP (Pro 500 / Pro+ 1000 / Premium 2000)
 *  is granted ONCE per ACCOUNT: the very first VIP purchase of ANY tier.
 *  Upgrades to a higher tier, renewals and balance re-purchases never
 *  re-grant it. The family-level check covers the legacy per-tier markers
 *  ("first:pro" etc.) too, so accounts that earned their first-tier XP
 *  before this rule never receive a second payout. */
import { TIER_INITIAL_XP } from "../../../shared/plan-benefits.ts";

export async function grantVipFirstXpOnce(
  db: Rtdb,
  uid: string,
  tier: "pro" | "pro_plus" | "premium",
  now: number,
  log?: (entry: Record<string, unknown>) => Promise<void>,
): Promise<void> {
  try {
    const fam = await db.ref(`economy/${uid}/xpGrants/vip_first`).get();
    const val = fam.val();
    if (fam.exists() && val && typeof val === "object" && Object.keys(val).length) return;
  } catch { /* a failed read falls through to the marker engine (still once) */ }
  await grantXpOnce(db, uid, "vip_first", "first:vip", TIER_INITIAL_XP[tier], now, log);
}

export async function grantXpOnce(
  db: Rtdb,
  uid: string,
  source: XpSource,
  refKey: string,
  xp: number,
  now: number,
  log?: (entry: Record<string, unknown>) => Promise<void>,
): Promise<XpGrantResult> {
  // PHASE 174 (owner) — VIP/Premium XP boost, +50%: the multiplier is applied
  // HERE, once, centrally (every source flows through this engine). VIP
  // status is verified SERVER-side via the shared expiry-aware entitlement
  // read (users/{uid}/profile + admins/{uid}) — a client-provided flag is
  // never trusted. Callers pass BASE XP (XP_RULES / caseXpForType /
  // propXpForPurchase); this is the ONLY multiplication for these sources.
  let tier: "pro" | "pro_plus" | "premium" | null = null;
  let mult = 1;
  try {
    const ent = await vipTierEntitlement(uid);
    tier = ent.tier;
    mult = ent.mult;
  } catch {
    tier = null; mult = 1; // entitlement read failure must never block the grant
  }
  // P183 (owner) — the boost is TIER-aware now: Pro 1.2× / Pro+ 1.5× /
  // Premium 2× overall XP multiplier (legacy flat 1.5× VIP is superseded;
  // legacy "monthly"/"yearly" plans map to the Pro tier).
  const gained = boostedXpByTier(xp, tier);
  const ref = db.ref(`economy/${uid}`);
  let passSeason: TraderPassSeason = traderPassSeasonForDate(now);
  try {
    passSeason = await resolveTraderPassSeason(db, now);
  } catch (error) {
    console.error("[xp] Trader Pass season config read failed; using the monthly default", error);
  }
  const passSeasonActive = traderPassSeasonStatus(passSeason, now) === "active";
  const passEventKey = traderPassEventKey(source, refKey);
  const withTraderPassXp = (economy: any, amount: number, eventAt: number) => {
    if (!passSeasonActive || amount <= 0 || eventAt < passSeason.startsAt || eventAt >= passSeason.endsAt) return economy;
    const progressBySeason = economy.traderPassSeasons || {};
    const nextProgress = applyTraderPassXp(
      progressBySeason,
      passSeason,
      source,
      passEventKey,
      amount,
      eventAt,
    );
    return nextProgress === progressBySeason
      ? economy
      : { ...economy, traderPassSeasons: nextProgress };
  };
  // P244 ROOT-CAUSE FIX — this declaration used to sit BELOW the transaction
  // while the transaction callback assigned it (P226): a TDZ ReferenceError
  // fired EVERY time the callback ran, so grantXpOnce threw, and every
  // /api/cases/open answered 500 "Unexpected server error" AFTER the case had
  // already been consumed and the fragment awarded — the client showed an
  // error, the user retried, and every retry burned another case. That is
  // exactly the "cases disappeared from the inventory" report. The variable
  // now lives BEFORE the transaction.
  let grantedRewardRows: LevelRewardRow[] = [];
  const result = await ref.transaction((eco: any) => {
    const e = eco || {};
    const grants = e.xpGrants || {};
    if (gained > 0 && grants[source]?.[refKey]) return e; // authoritative re-check — never twice
    const prevLevel = levelForXp(Number(e.xp) || 0);
    const newXp = (Number(e.xp) || 0) + gained;
    const newLevel = levelForXp(newXp);

    // credit case bundles for every newly reached level + the PHASE 102
    // backfill for users already past level 30 (shared pure engine — the
    // marker logic is the single idempotency guard, see shared/level-rewards)
    let cases = Number(e.cases) || 0;
    let goldCases = Number(e.goldCases) || 0;
    let tradingCases = Number(e.tradingCases) || 0;
    const bundles = applyLevelBundles(prevLevel, newLevel, grants.levelRewards, cases, goldCases, tradingCases, now);
    grantedRewardRows = bundles.levelRewards; // P226 — the ACTUAL rewards granted this grant
    cases = bundles.cases;
    goldCases = bundles.goldCases;
    tradingCases = bundles.tradingCases;
    const levelRewardMarkers = bundles.markers;
    const levelRewards = bundles.levelRewards;

    const nextGrants = { ...grants };
    // P174 — the marker stores the BOOSTED amount + the applied multiplier
    // (additive field) so every grant is auditable after the fact.
    if (gained > 0) nextGrants[source] = { ...(nextGrants[source] || {}), [refKey]: { xp: gained, at: now, mult } };
    if (levelRewards.length) nextGrants.levelRewards = levelRewardMarkers;

    return withTraderPassXp({
      ...e,
      coins: e.coins || 0,
      cases,
      goldCases,
      tradingCases,
      xp: newXp,
      level: newLevel,
      xpGrants: nextGrants,
      updatedAt: now,
      __xpGained: gained,
      __levelUp: newLevel > prevLevel,
    }, gained, now) as any;
  });
  if (!result?.committed) {
    return { granted: false, gained: 0, xp: 0, level: 0, levelUp: false, levelRewards: [], reason: "conflict" };
  }
  const raw = result.snapshot.val() || {};
  const gainedActual = Number(raw.__xpGained) || 0;
  const out: XpGrantResult = {
    granted: gainedActual > 0,
    gained: gainedActual,
    xp: Number(raw.xp) || 0,
    level: levelForXp(Number(raw.xp) || 0),
    levelUp: raw.__levelUp === true,
    levelRewards: [],
    reason: gainedActual === 0 ? "already_granted" : undefined,
  };
  if (passSeasonActive) {
    await notifyPendingTraderPassLevels(
      db,
      uid,
      passSeason,
      raw.traderPassSeasons?.[passSeason.id],
      now,
    );
  }
  // audit trail — the ledger entry lists crossed levels implicitly via level
  if (out.granted && log) {
    await log({ type: `xp_${source}`, uid, refKey, xp: out.gained, level: out.level, levelUp: out.levelUp, at: now }).catch(() => {});
  }
  // P155 — LEVEL UP: one idempotent notification per level (important);
  // XP EARNED: only for sources that have NO notification of their own
  // (referral / vip) so the bell never doubles an event. Task and case
  // grants notify through their own "task completed"/"case opened" records.
  // P219 (owner) — trade_profit (the prop trading profit XP) joins the
  // notification here: the notification rides INSIDE the granted branch
  // (it can only exist AFTER the XP was actually credited), carries the
  // ACTUAL credited amount (boost included) and its id embeds the refKey
  // (trade:{tradeId}) — exactly one notification per credited grant, and
  // simultaneous awards land as separate ids so the queue never loses one.
  // P253 (owner) — prop_purchase joins: EVERY prop-purchase XP grant now
  // arrives as a bell notification with the exact credited amount.
  if (out.granted && (source === "vip_first" || source === "daily" || source === "weekly" || source === "trade_profit" || source === "prop_purchase")) {
    void db.ref(`notifications/${uid}/xp_${source}_${refKey}`).update({
      category: "rewards",
      priority: "normal",
      title: `+${out.gained} XP earned`,
      body: source === "vip_first" ? "VIP activity credited to your level progress."
        : source === "trade_profit" ? "You earned this XP from your prop trading profit."
        : source === "prop_purchase" ? "XP from your prop account purchase was credited to your level progress."
        : "Reward claim credited to your level progress.",
      url: "/profile",
      priorityFallback: undefined,
      at: now,
      readAt: null,
    }).catch(() => {});
  }
  if (out.levelUp) {
    // P226 (owner) — the level-up notification carries the EXACT numbers and
    // the ACTUAL reward bundles credited by THIS grant (several levels
    // crossed at once are summarized as one accurate list — the id stays
    // level-scoped, so retried XP updates can never duplicate it).
    const prevLevel = levelForXp(Math.max(0, (Number(raw.xp) || 0) - gainedActual));
    // P245 — the reward list names EVERY reward actually credited (per level
    // crossed); with no reward unlocked the message says so plainly.
    const rewardText = grantedRewardRows.length
      ? `Rewards credited: ` + grantedRewardRows.map((r) =>
          `L${r.level} (${[r.inspire ? `${r.inspire} INSP` : "", r.gold ? `${r.gold} gold` : "", r.trading ? `${r.trading} trading case${r.trading === 1 ? "" : "s"}` : ""].filter(Boolean).join(" + ") || "bundle"})`).join(", ")
      : "You reached a new Level without an additional reward.";
    const luTitle = `LEVEL UP! You reached Level ${out.level}`;
    const luBody = [
      `Previous Level: ${prevLevel} · New Level: ${out.level}`,
      `XP earned: +${gainedActual.toLocaleString("en-US")} · Total XP: ${(Number(raw.xp) || 0).toLocaleString("en-US")}`,
      rewardText,
    ].join("\n");
    // P245 — dedicated "levels" category: the bell's "Levels & XP" filter
    void db.ref(`notifications/${uid}/levelup_${out.level}`).update({
      category: "levels",
      priority: "important",
      title: luTitle,
      prevLevel,
      newLevel: out.level,
      body: luBody,
      url: "/rewards",
      at: now,
      readAt: null,
    }).catch(() => {});
    // push rides the same event (best-effort)
    void (async () => {
      try {
        const { sendUserPush, pushEnabledFor } = await import("./webpush-server");
        if (await pushEnabledFor(uid, "systemNotifs")) {
          await sendUserPush(uid, { title: luTitle, body: luBody, url: "/rewards", tag: `levelup_${out.level}` });
        }
      } catch { /* push is best-effort */ }
    })();
  }
  // P81 §8 — reaching Level 30 grants ONE free $5,000 2-Step challenge
  // (standard ruleset, burn after payout). Idempotent: the xpGrants marker
  // is written before anything else so a crash can never double-grant.
  if (out.levelUp && out.level >= FREE_PROP_LEVEL) {
    await grantFreePropLevel(db, uid, now).catch((e) => console.error("[xp] free prop grant failed", e));
  }
  return out;
}

/**
 * PHASE 102 — the Level-30 reward: ONE free $10,000 2-Step challenge in the
 * OFFICIAL configuration — phase-1 target 10% (phase 2 = ×0.5 = 5% via the
 * existing PHASE2_FACTOR machine), 3% max daily loss, 6% max drawdown, 80/20
 * profit split, Burn-after-payout ON, no charge. Granted through the SAME
 * createAccount path every purchased challenge uses.
 *
 * Idempotency: the xpGrants/freeProp30 marker is written BEFORE the account
 * is created, so a concurrent/crashed/replayed grant can never create two
 * accounts; if the creation itself fails the marker is released so the next
 * level-up or claim retries instead of silently eating the reward. Users who
 * already received the earlier $5,000 level-30 account keep it (their marker
 * exists) — no retroactive re-grant, no duplicates.
 */
const FREE_PROP_LEVEL = 30;

async function grantFreePropLevel(db: any, uid: string, now: number) {
  const markerRef = db.ref(`economy/${uid}/xpGrants/freeProp30`);
  // P179 (audit P2) — the marker claim is now a TRANSACTION: the old
  // check-then-set (`get` then `set`) let two concurrent level-up grants both
  // pass the existence check and create TWO free $10,000 accounts. The
  // transaction commits the pending marker exactly once — the loser re-reads
  // the committed marker and exits.
  const claimTx = await markerRef.transaction((cur: any) => {
    if (cur) return; // already claimed (pending or done) — abort (P119: value-return via undefined abort is intended here, the marker is presence-only)
    return { at: now, pending: true };
  });
  if (!claimTx.committed) return;
  try {
    const { createAccount } = await import("../trading/store");
    const account = await createAccount(uid, "Level 30 Reward", 10000, {
      rules: {
        profitTargetPct: 10,
        maxDrawdownPct: 6,
        dailyLossLimitPct: 3,
        minTradingDays: null,
        maxLotsTotal: null,
        maxLotsPerOrder: null,
        maxOpenPositions: null,
        maxTradingDays: null,
      } as any,
      challengeName: "Level 30 reward — free 2-Step $10K",
      burnAfterPayout: true,
      kind: "2step",
      profitSplitPct: 80,
    });
    await markerRef.set({ at: now, accountId: account.id });
    await logLedger({ type: "free_prop_level30", uid, accountId: account.id, level: FREE_PROP_LEVEL, size: 10000 }).catch(() => {});
  } catch (e) {
    await markerRef.set(null).catch(() => {});
    throw e;
  }
}

/** Prop-purchase XP: standard sizes grant per the P76 table, unlisted sizes 0. */
export function propPurchaseXp(size: number): { xp: number; listed: boolean } {
  const xp = propXpForSize(size);
  return { xp, listed: xp > 0 };
}
