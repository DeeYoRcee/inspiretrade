/**
 * POST /api/rewards/claim  — single Vercel function (12/12 slots; NO new
 * functions allowed), now a small dispatcher on `action`:
 *
 *   action=claim (default, unchanged behavior since Phase 32)
 *     PUBG-style 7-day login cycle: days 1-6 grant an Inspire Case (5k$
 *     fragments), day 7 grants the Gold Case (10k$). VIPs build the second
 *     7-day track (Gold / Trading case). P78: every successful claim also
 *     grants the fixed daily-claim XP inside the SAME economy transaction.
 *
 *   action=xp  (retired in Phase 77)
 *     The journal/replay/backtest activity XP and the weekly consistency
 *     bonus were REMOVED by owner decision — XP now comes only from the
 *     daily claim, case openings, the first VIP purchase, referrals and
 *     prop purchases. The action answers 400 XP_DISABLED so stale clients
 *     fail loudly instead of silently expecting a grant. XP still lives
 *     under economy/{uid} which is SERVER-ONLY-WRITE in
 *     database.rules.json — clients can never forge XP.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, localDate, previousDate, logLedger } from "../lib/firebase";
import { REWARD_CYCLE_DAYS, cycleDayOf, caseTypeForCycleDay, CASES } from "../lib/fragments";
import { isVipActive } from "../lib/vip";
import { createAccount } from "../trading/store";
import { DEFAULT_PROP_RULES } from "../../../shared/trading-engine";
import { makePaymentReference } from "../wallet/pay402-core";
import {
  XP_RULES, levelForXp, levelStyleFor, totalXpForLevel, xpForNextLevel, levelRewardById, levelTitleById,
} from "../../../shared/xp";

/**
 * P84.1 — the Level-20 reward is now AUTO-GRANTED: the moment a claim lands
 * the trader at level 20 (or the next claim of anyone already past it), a
 * real $5,000 2-Step challenge account (standard rules, burn-after-payout)
 * is created in their prop list. Idempotent via an exclusive transaction on
 * economy.rewardClaims/prop5000 — two devices can never double-grant. On an
 * account-creation failure the flag is released so the next claim retries
 * instead of silently eating the reward. The old pending-review request
 * flow stays for the level-100 weekly reward only.
 */
async function grantLevel20Prop(uid: string, economy: any, now: number): Promise<void> {
  const db = rtdb();
  try {
    const level = levelForXp(Number(economy?.xp) || 0);
    if (level < 20) return;
    const ecoRef = db.ref(`economy/${uid}/rewardClaims/prop5000`);
    const claim = await ecoRef.transaction((cur: any) => {
      if (cur && cur.status === "granted") return undefined; // already granted
      return { status: "granted", grantedAt: now, level };
    });
    if (!claim.committed) return;
    const account = await createAccount(uid, "2-Step $5,000", 5000, {
      rules: { ...DEFAULT_PROP_RULES },
      challengeName: "Level-20 Reward — 2-Step $5,000",
      burnAfterPayout: true,
      orderId: null,
    });
    const orderRef = db.ref(`orders/${uid}`).push();
    await orderRef.set({
      id: orderRef.key,
      uid,
      kind: "prop",
      label: "2-Step $5,000",
      size: 5000,
      priceUsd: 20,
      burnAfterPayout: true,
      payWith: "reward",
      status: "paid",
      accountId: account.id,
      reference: makePaymentReference("PROP"),
      createdAt: now,
      paidAt: now,
      note: "level-20 reward (auto-granted)",
    });
    await logLedger({ type: "reward_prop5000_granted", uid, level, accountId: account.id });
  } catch (e: any) {
    // release the flag so the next claim retries; log the failure loudly
    await rtdb().ref(`economy/${uid}/rewardClaims/prop5000`).set(null).catch(() => {});
    await logLedger({ type: "reward_prop5000_failed", uid, error: String(e?.code || e?.message || "error") }).catch(() => {});
  }
}

/** XP response block shared by both actions. */
function xpBlock(totalXp: number, gained: number, levelUp: boolean) {
  const level = levelForXp(totalXp);
  const style = levelStyleFor(level);
  return {
    gained,
    xp: totalXp,
    level,
    levelUp,
    style: { id: style.id, name: style.name, color: style.color },
    nextLevelXp: totalXpForLevel(level + 1),
    xpForNext: xpForNextLevel(level),
    levelStartXp: totalXpForLevel(level),
  };
}

/**
 * P74 — prop reward request (level 20 $5k / level 100 weekly). Eligibility is
 * checked SERVER-SIDE from economy.xp (clients cannot forge level or XP). The
 * request lands in rewardRequests/{id} (audit trail) as pending_review and is
 * moved to approved/rejected/delivered ONLY by the owner's admin review — no
 * automatic payouts happen here. The weekly reward is scoped per week and may
 * be re-requested after a rejection; the $5k request is once ever.
 */
async function requestPropReward(uid: string, body: any, now: number, res: any) {
  const db = rtdb();
  const rewardId = String(body?.rewardId || "");
  const def = levelRewardById(rewardId);
  if (!def) throw new HttpError(400, "BAD_REWARD", "Unknown reward");
  const last7 = Array.from({ length: 7 }, (_, i) => localDate(5, new Date(now - i * 86400000)));
  const weekId = `w-${[...last7].sort()[0]}`;
  const scopedId = def.kind === "weekly_prop_eligibility" ? `${rewardId}:${weekId}` : rewardId;
  const ecoRef = db.ref(`economy/${uid}`);
  const eco = (await ecoRef.get()).val() || {};
  const level = levelForXp(Number(eco.xp) || 0);
  if (level < def.level) {
    return res.status(200).json({ ok: true, granted: false, reason: "locked", requiredLevel: def.level, level });
  }
  const existing = eco.rewardClaims?.[scopedId];
  if (existing && existing.status !== "rejected") {
    return res.status(200).json({ ok: true, granted: false, reason: "already", status: existing.status });
  }
  const requestId = db.ref("rewardRequests").push().key as string;
  const result = await ecoRef.transaction((e: any) => {
    const x = e || {};
    if (x.rewardClaims?.[scopedId] && x.rewardClaims[scopedId].status !== "rejected") return x;
    return {
      ...x,
      rewardClaims: { ...(x.rewardClaims || {}), [scopedId]: { status: "pending_review", requestedAt: now, requestId, level } },
      updatedAt: now,
    } as any;
  });
  if (!result.committed) throw new HttpError(409, "REWARD_CONFLICT", "Reward request conflict, retry");
  await db.ref(`rewardRequests/${requestId}`).set({
    uid, rewardId, scopedId, status: "pending_review", requestedAt: now, levelAtRequest: level,
    ...(def.kind === "weekly_prop_eligibility" ? { weekId } : {}),
    history: [{ status: "pending_review", at: now }],
  });
  await logLedger({ type: "reward_request", uid, rewardId: scopedId, requestId, level });
  return res.status(200).json({ ok: true, granted: true, status: "pending_review", requestId });
}

export default handle(async (req, res) => {
  assertPost(req);
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const action = String(body.action || req.query?.action || "claim");

  if (action === "xp") {
    // P77 — activity XP retired (see header). Stale clients fail loudly.
    throw new HttpError(400, "XP_DISABLED", "Activity XP was retired in Phase 77 — XP now comes from the daily claim, cases, VIP, referrals and prop purchases only.");
  }

  if (action === "prop-reward") {
    const user = await requireUser(req);
    return requestPropReward(user.uid, body, Date.now(), res);
  }

  if (action === "title-equip") {
    // P76 — level titles replace badges. Equipping is SERVER-VALIDATED: the
    // title unlocks only at its level (server-authoritative economy.xp), and
    // the matching frame is written to the server-owned frames/{uid} node the
    // profile renderer consumes.
    const user = await requireUser(req);
    const titleId = String(body?.titleId || "");
    const title = levelTitleById(titleId);
    if (!title) throw new HttpError(400, "BAD_TITLE", "Unknown title");
    const eco = (await rtdb().ref(`economy/${user.uid}`).get()).val() || {};
    const level = levelForXp(Number(eco.xp) || 0);
    if (level < title.level) {
      throw new HttpError(403, "TITLE_LOCKED", `This title unlocks at level ${title.level}`);
    }
    await rtdb().ref(`economy/${user.uid}/equippedTitle`).set(titleId);
    // P89 — only titles WITH a frame touch frames/{uid} (Pro has none: the
    // currently equipped frame must survive equipping Pro)
    if (title.frame) {
      await rtdb().ref(`frames/${user.uid}`).set({ frame: title.frame, at: Date.now() });
    }
    await logLedger({ type: "title_equip", uid: user.uid, titleId, frame: title.frame ?? null, level });
    return res.status(200).json({ ok: true, titleId, frame: title.frame ?? null, level });
  }

  // ---------- action=claim (unchanged daily reward flow + XP hook) ----------
  const user = await requireUser(req);
  const now = Date.now();
  const today = localDate(); // Asia/Tashkent (UTC+5), no DST

  // VIP status read BEFORE the transaction (a second RTDB read — the owner is
  // a VIP too, per product decision).
  const [profile, adminFlag] = await Promise.all([
    rtdb().ref(`users/${user.uid}/profile`).get(),
    rtdb().ref(`admins/${user.uid}`).get(),
  ]);
  const p = profile.val() || {};
  // P64R4 — expiry-aware check (premiumPlan presence alone no longer grants:
  // revoked/expired rows keep the old plan label)
  const isVip = isVipActive(p) || adminFlag.val() === true;

  const result = await rtdb()
    .ref(`economy/${user.uid}`)
    .transaction((current: any) => {
      let eco = current || { coins: 0, cases: 0, goldCases: 0, streak: 0, totalClaimed: 0 };
      if (eco.lastClaimDate === today) return undefined; // abort: already claimed
      const continued = eco.lastClaimDate === previousDate(today);
      // Number() guard: a streak stored as a string ("7") would otherwise be
      // concatenated ("7" + 1 = "71") and the 7-day cycle would never follow
      // 1→7 again — the reported "cycle doesn't restart" bug. One claim
      // normalizes the field back to a clean number.
      const streak = continued ? Math.floor(Number(eco.streak) || 0) + 1 : 1;
      const cycleDay = cycleDayOf(streak);
      const caseType = caseTypeForCycleDay(cycleDay);

      // VIP track — same day rhythm as the normal cycle (it advances in
      // lockstep: one claim per local day moves both streaks together).
      let vipCaseType: string | null = null;
      if (isVip) {
        const vipContinued = eco.vipLastClaimDate === previousDate(today);
        const vipStreak = vipContinued ? Math.floor(Number(eco.vipStreak) || 0) + 1 : 1;
        const vipCycleDay = cycleDayOf(vipStreak);
        vipCaseType = vipCycleDay >= REWARD_CYCLE_DAYS ? "trading" : "gold";
        eco = {
          ...eco,
          vipStreak,
          vipLastClaimDate: today,
          goldCases: (eco.goldCases || 0) + (vipCaseType === "gold" ? 1 : 0),
          tradingCases: (eco.tradingCases || 0) + (vipCaseType === "trading" ? 1 : 0),
        };
      }

      // P78 XP hook — the fixed daily-claim XP rides the SAME atomic
      // transaction (idempotent per local day via xpGrants).
      const prevXp = Number(eco.xp) || 0;
      const prevLevel = levelForXp(prevXp);
      const gainedXp = XP_RULES.dailyClaim.xp;
      const newXp = prevXp + gainedXp;

      // spread eco — a transaction return REPLACES the node, so a bare object
      // would wipe fields written elsewhere (customCases from opened custom
      // cases, future fields); coins stay untouched — cases only
      return {
        ...eco,
        coins: eco.coins || 0,
        cases: (eco.cases || 0) + (caseType === "inspire" ? 1 : 0),
        goldCases: (eco.goldCases || 0) + (caseType === "gold" ? 1 : 0),
        streak,
        lastClaimDate: today,
        totalClaimed: (eco.totalClaimed || 0) + 1,
        xp: newXp,
        level: levelForXp(newXp),
        xpGrants: { ...(eco.xpGrants || {}), daily: { ...(eco.xpGrants?.daily || {}), [today]: { xp: gainedXp, at: now, day: today } } },
        // P84 — the daily counter MUST fall back to 0 before incrementing:
        // Number(undefined) + 1 = NaN, and the RTDB rejects NaN on write —
        // the whole claim transaction threw and surfaced as "Unexpected
        // server error" for every user whose day had no xpMeta row yet.
        xpMeta: { ...(eco.xpMeta || {}), [today]: { ...(eco.xpMeta?.[today] || {}), daily: (Math.floor(Number(eco.xpMeta?.[today]?.daily)) || 0) + 1 } },
        updatedAt: now,
        __xpGained: gainedXp,
        __levelUp: levelForXp(newXp) > prevLevel,
      } as any;
    });

  if (!result.committed) {
    // P75 — idempotent claim: authedFetch may retry a claim whose response was
    // lost, and a second device can re-request after the grant already
    // happened. Answer with the SAME response shape (gained 0) instead of a
    // 409 — the client renders the claimed screen deterministically and the
    // reported "Something went wrong + raw id" class disappears.
    const ecoSnap = await rtdb().ref(`economy/${user.uid}`).get();
    const economyRaw = (ecoSnap.val() || {}) as any;
    const { __xpGained: _g, __levelUp: _u, ...economy } = economyRaw;
    const cycleDay = cycleDayOf(Number(economy.streak) || 1);
    const caseType = caseTypeForCycleDay(cycleDay);
    const vipCycleDay = isVip ? cycleDayOf(Math.floor(Number(economy.vipStreak) || 1)) : 0;
    await logLedger({ type: "daily_claim_duplicate", uid: user.uid, day: today, streak: Number(economy.streak) || 1, vip: isVip });
    // P84.1 — level-20 auto-grant also runs on the duplicate path: a user who
    // crossed level 20 via XP from cases gets the $5k account on their next
    // claim even if today was already claimed
    await grantLevel20Prop(user.uid, economy, Date.now());
    return res.status(200).json({
      ok: true,
      already: true,
      economy,
      reward: { cycleDay, caseType, caseName: CASES[caseType].name },
      vipReward: isVip
        ? { cycleDay: vipCycleDay, caseType: vipCycleDay >= REWARD_CYCLE_DAYS ? "trading" : "gold", caseName: vipCycleDay >= REWARD_CYCLE_DAYS ? CASES.trading.name : CASES.gold.name }
        : null,
      xp: xpBlock(Number(economy.xp) || 0, 0, false),
    });
  }

  const economyRaw = result.snapshot.val();
  const { __xpGained, __levelUp, ...economy } = economyRaw;
  const cycleDay = cycleDayOf(economy.streak);
  const caseType = caseTypeForCycleDay(cycleDay);
  const vipCycleDay = isVip ? cycleDayOf(Math.floor(Number(economy.vipStreak) || 1)) : 0;
  await logLedger({
    type: "daily_claim", uid: user.uid, streak: economy.streak, day: today, cycleDay, caseType,
    vip: isVip, vipCycleDay: vipCycleDay || undefined,
    vipCaseType: isVip ? (vipCycleDay >= REWARD_CYCLE_DAYS ? "trading" : "gold") : undefined,
    xpGained: __xpGained,
  });

  // P84.1 — level-20 auto-grant rides every successful claim
  await grantLevel20Prop(user.uid, economy, Date.now());

  res.status(200).json({
    ok: true,
    economy,
    reward: { cycleDay, caseType, caseName: CASES[caseType].name },
    vipReward: isVip
      ? { cycleDay: vipCycleDay, caseType: vipCycleDay >= REWARD_CYCLE_DAYS ? "trading" : "gold", caseName: vipCycleDay >= REWARD_CYCLE_DAYS ? CASES.trading.name : CASES.gold.name }
      : null,
    xp: xpBlock(Number(economy.xp) || 0, Number(__xpGained) || 0, !!__levelUp),
  });
});
