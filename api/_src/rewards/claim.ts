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
 *   action=xp  (P78 — Trader Level & XP system)
 *     Server-authoritative XP for platform activities: journal entries,
 *     finished replay sessions, saved backtests and the weekly consistency
 *     bonus. XP lives under economy/{uid} which is SERVER-ONLY-WRITE in
 *     database.rules.json — clients can never forge XP. Every grant is
 *     deduped by reference id and capped per local day (XP_RULES in
 *     shared/xp.ts); referenced activity nodes are verified to exist before
 *     XP is granted. Journal XP rewards DOCUMENTING trades, not volume.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, localDate, previousDate, logLedger } from "../lib/firebase";
import { REWARD_CYCLE_DAYS, cycleDayOf, caseTypeForCycleDay, CASES } from "../lib/fragments";
import { isVipActive } from "../lib/vip";
import {
  XP_RULES, levelForXp, levelStyleFor, totalXpForLevel, xpForNextLevel, levelRewardById, levelTitleById,
} from "../../../shared/xp";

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

/** Source → the client-writable node the referenced activity must exist in. */
const XP_SOURCE_NODE: Record<string, string> = {
  journal: "trades",
  replay: "replaySessions",
  backtest: "backtests",
};

/** P78 — activity XP grant. Verified, deduped, daily-capped, race-safe. */
async function grantActivityXp(uid: string, body: any, now: number, res: any) {
  const db = rtdb();
  const source = String(body?.source || "");
  if (!(source in XP_SOURCE_NODE) && source !== "weekly") {
    throw new HttpError(400, "BAD_XP_SOURCE", "Unknown XP activity");
  }
  const today = localDate();
  const ecoRef = db.ref(`economy/${uid}`);
  const ecoRefBefore = (await ecoRef.get()).val() || {};

  if (source === "weekly") {
    // Weekly consistency bonus: ≥XP_RULES.weeklyBonus.minDays of the last 7
    // days must carry at least one journal XP grant. Idempotent per week id
    // (the week id is derived from the earliest of the last 7 Tashkent dates).
    const last7 = Array.from({ length: 7 }, (_, i) => localDate(5, new Date(now - i * 86400000)));
    const weekId = `w-${[...last7].sort()[0]}`;
    const meta = ecoRefBefore.xpMeta || {};
    const journalDays = last7.filter((d) => Number(meta?.[d]?.journal) > 0).length;
    if (ecoRefBefore.xpGrants?.weekly?.[weekId]) {
      return res.status(200).json({ ok: true, granted: false, reason: "already_claimed", ...xpBlock(Number(ecoRefBefore.xp) || 0, 0, false) });
    }
    if (journalDays < XP_RULES.weeklyBonus.minDays) {
      return res.status(200).json({ ok: true, granted: false, reason: "not_ready", days: journalDays, needed: XP_RULES.weeklyBonus.minDays, ...xpBlock(Number(ecoRefBefore.xp) || 0, 0, false) });
    }
    const result = await ecoRef.transaction((eco: any) => {
      const e = eco || {};
      if (e.xpGrants?.weekly?.[weekId]) return e; // authoritative re-check
      const gained = XP_RULES.weeklyBonus.xp;
      const prevLevel = levelForXp(Number(e.xp) || 0);
      const xp = (Number(e.xp) || 0) + gained;
      return {
        ...e,
        xp,
        level: levelForXp(xp),
        xpGrants: { ...(e.xpGrants || {}), weekly: { ...(e.xpGrants?.weekly || {}), [weekId]: { xp: gained, at: now, days: journalDays } } },
        updatedAt: now,
        __levelUp: levelForXp(xp) > prevLevel,
      } as any;
    });
    if (!result.committed) throw new HttpError(409, "XP_CONFLICT", "XP grant conflict, retry");
    const raw = result.snapshot.val();
    const { __levelUp, ...eco } = raw;
    const gained = Math.max(0, (Number(eco.xp) || 0) - (Number(ecoRefBefore.xp) || 0));
    await logLedger({ type: "xp_weekly", uid, weekId, days: journalDays, xp: gained, level: eco.level });
    return res.status(200).json({ ok: true, granted: gained > 0, reason: gained > 0 ? undefined : "already_claimed", ...xpBlock(Number(eco.xp) || 0, gained, !!__levelUp && gained > 0) });
  }

  const refId = String(body?.refId || "").slice(0, 120);
  if (!refId) throw new HttpError(400, "MISSING_REF", "Missing activity reference");

  // Verify the referenced activity actually exists (admin read of the
  // client-writable node) — XP cannot be claimed for phantom activities.
  const node = XP_SOURCE_NODE[source];
  if (!(await db.ref(`${node}/${uid}/${refId}`).get()).exists()) {
    throw new HttpError(400, "INVALID_REF", "Referenced activity not found");
  }

  const rule = XP_RULES[source as "journal" | "replay" | "backtest"];
  const beforeXp = Number(ecoRefBefore.xp) || 0;
  const result = await ecoRef.transaction((eco: any) => {
    const e = eco || {};
    if (e.xpGrants?.[source]?.[refId]) return e; // duplicate — no change
    const meta = e.xpMeta?.[today] || {};
    if (Number(meta[source]) >= rule.dailyCap) return e; // daily cap — no change
    const gained = rule.xp;
    const prevLevel = levelForXp(Number(e.xp) || 0);
    const xp = (Number(e.xp) || 0) + gained;
    return {
      ...e,
      xp,
      level: levelForXp(xp),
      xpGrants: { ...(e.xpGrants || {}), [source]: { ...(e.xpGrants?.[source] || {}), [refId]: { xp: gained, at: now, day: today } } },
      xpMeta: { ...(e.xpMeta || {}), [today]: { ...meta, [source]: Number(meta[source]) + 1 } },
      updatedAt: now,
      __levelUp: levelForXp(xp) > prevLevel,
    } as any;
  });
  if (!result.committed) throw new HttpError(409, "XP_CONFLICT", "XP grant conflict, retry");
  const raw = result.snapshot.val();
  const { __levelUp, ...eco } = raw;
  const afterXp = Number(eco.xp) || 0;
  const granted = afterXp > beforeXp;
  const reason = !granted
    ? (eco.xpGrants?.[source]?.[refId] ? "already_claimed" : Number(eco.xpMeta?.[today]?.[source]) >= rule.dailyCap ? "daily_cap" : "unknown")
    : undefined;
  await logLedger({ type: "xp_grant", uid, source, refId, xp: granted ? rule.xp : 0, level: eco.level, day: today });
  return res.status(200).json({ ok: true, granted, reason, ...xpBlock(afterXp, granted ? rule.xp : 0, granted && !!__levelUp) });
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
    const user = await requireUser(req);
    return grantActivityXp(user.uid, body, Date.now(), res);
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
    await rtdb().ref(`frames/${user.uid}`).set({ frame: title.frame, at: Date.now() });
    await logLedger({ type: "title_equip", uid: user.uid, titleId, frame: title.frame, level });
    return res.status(200).json({ ok: true, titleId, frame: title.frame, level });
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
        xpMeta: { ...(eco.xpMeta || {}), [today]: { ...(eco.xpMeta?.[today] || {}), daily: Number(eco.xpMeta?.[today]?.daily) + 1 } },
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
