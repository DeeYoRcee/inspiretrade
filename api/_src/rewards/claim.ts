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
import { makePaymentReference } from "../wallet/pay402-core";
import { grantXpOnce } from "../lib/xp-server";
import { pushNotif } from "../lib/notify";
import { LEGACY_SEED_URLS, TASKS, sanitizeTask, type TaskDef } from "./task-seed";
import {
  XP_RULES, levelForXp, levelStyleFor, totalXpForLevel, xpForNextLevel, levelTitleById,
  boostedXp, VIP_XP_MULTIPLIER,
} from "../../../shared/xp";
import { prestigeUnlocked, syncPrestigeUnlocks } from "../lib/prestige.ts";
import { prestigeTierByTitle } from "../../../shared/prestige.ts";
import { tierForPlanValue, TIER_XP_MULTIPLIER } from "../../../shared/plan-benefits";
import {
  claimTraderPassReward,
  getTraderPassState,
  markTraderPassCelebrationSeen,
} from "./trader-pass";

/**
 * P84.1 + P101.4 — every LEVEL_REWARD prop account is AUTO-GRANTED, the
 * request flow is retired (owner request): the moment a claim lands the
 * trader at the reward's level (or the next claim / Levels-page sync of
 * anyone already past it), a real 2-Step challenge account (standard rules,
 * burn-after-payout) is created in their prop list:
 *   - prop5000 (level 20)   → one ever: "Level-20 Reward — 2-Step $5,000"
 *   - prop_weekly (level 100) → one per week (weekId-scoped): "Weekly Reward"
 * Idempotent via an exclusive transaction on economy.rewardClaims/{id} — two
 * devices can never double-grant. On an account-creation failure the flag is
 * released so the next claim/sync retries instead of silently eating the
 * reward. The pending-review rewardRequests queue is no longer written.
 */
const AUTO_PROP_REWARDS: { id: string; minLevel: number; weekly: boolean; label: string; size: number; ledger: string }[] = [
  { id: "prop5000", minLevel: 20, weekly: false, label: "2-Step $5,000", size: 5000, ledger: "reward_prop5000_granted" },
  // P172 (owner) — the roadmap grows: a one-ever $25,000 2-Step at level 40
  // and a one-ever $50,000 2-Step at level 50 (same idempotent mechanism).
  // The level-30 $10,000 grant stays in xp-server.ts grantFreePropLevel.
  { id: "prop25000", minLevel: 40, weekly: false, label: "2-Step $25,000", size: 25000, ledger: "reward_prop25000_granted" },
  { id: "prop50000", minLevel: 50, weekly: false, label: "2-Step $50,000", size: 50000, ledger: "reward_prop50000_granted" },
  { id: "prop_weekly", minLevel: 100, weekly: true, label: "2-Step $5,000", size: 5000, ledger: "reward_prop_weekly_granted" },
];

function weeklyScopeId(now: number): string {
  // same week window the old request flow used: the oldest of the last 7
  // Asia/Tashkent local dates (UTC+5, no DST)
  const last7 = Array.from({ length: 7 }, (_, i) => localDate(5, new Date(now - i * 86400000)));
  return `w-${[...last7].sort()[0]}`;
}

async function autoGrantPropReward(uid: string, def: (typeof AUTO_PROP_REWARDS)[number], economy: any, now: number): Promise<string | null> {
  const db = rtdb();
  const level = levelForXp(Number(economy?.xp) || 0);
  if (level < def.minLevel) return null;
  const scopedId = def.weekly ? `${def.id}:${weeklyScopeId(now)}` : def.id;
  const ecoRef = db.ref(`economy/${uid}/rewardClaims/${scopedId}`);
  const claim = await ecoRef.transaction((cur: any) => {
    if (cur && cur.status === "granted") return undefined; // already granted
    return { status: "granted", grantedAt: now, level, rewardId: def.id };
  });
  if (!claim.committed) return null;
  try {
    // P217 (owner) — reward accounts carry the REAL 2-Step ruleset (the same
    // rules the level-30 free grant uses): daily loss 3%, max drawdown 6%,
    // step-1 target 10% (phase 2 auto-halves to 5%), 80/20 split, no min days.
    // The previous DEFAULT_PROP_RULES here said daily 5 / maxDD 10 and left
    // kind null — the label said "2-Step" but the account did not obey it.
    const account = await createAccount(uid, def.label, def.size, {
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
      challengeName: def.weekly ? `Weekly Reward — ${def.label}` : `Level-${def.minLevel} Reward — ${def.label}`,
      burnAfterPayout: true,
      orderId: null,
      kind: "2step",
      profitSplitPct: 80,
    });
    const orderRef = db.ref(`orders/${uid}`).push();
    await orderRef.set({
      id: orderRef.key,
      uid,
      kind: "prop",
      label: def.label,
      size: def.size,
      priceUsd: 20,
      burnAfterPayout: true,
      payWith: "reward",
      status: "paid",
      accountId: account.id,
      reference: makePaymentReference("PROP"),
      createdAt: now,
      paidAt: now,
      note: def.weekly ? `weekly reward (auto-granted, ${scopedId})` : `level-${def.minLevel} reward (auto-granted)`,
    });
    await logLedger({ type: def.ledger, uid, level, accountId: account.id, scopedId });
    // P245 — the reward is announced only AFTER the account + order actually
    // landed (this line runs past every creation step); the id embeds the
    // stable scopedId so a re-run can never duplicate the announcement.
    void pushNotif(rtdb(), uid, `prop_reward_${scopedId}`, {
      category: "rewards",
      priority: "important",
      title: `Reward unlocked — ${def.label}`,
      body: `A $${Number(def.size).toLocaleString("en-US")} funded challenge account was credited to your account.`,
      url: "/prop-firm",
      at: now,
    });
    return account.id;
  } catch (e: any) {
    // release the flag so the next claim retries; log the failure loudly
    await ecoRef.set(null).catch(() => {});
    await logLedger({ type: `${def.id}_failed`, uid, scopedId, error: String(e?.code || e?.message || "error") }).catch(() => {});
    return null;
  }
}

/** Every claim / Levels-page sync: grant every due prop reward (idempotent). */
async function autoGrantPropRewards(uid: string, economy: any, now: number): Promise<void> {
  for (const def of AUTO_PROP_REWARDS) await autoGrantPropReward(uid, def, economy, now);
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
 * P101.4 — prop-reward sync (replaces the retired request flow). Called by
 * the Levels page on load (no rewardId → all due rewards) or by stale clients
 * still sending a rewardId. Eligibility is checked SERVER-SIDE from
 * economy.xp (clients cannot forge level or XP) and eligible prop accounts
 * are created IMMEDIATELY — no owner review, no rewardRequests writes. The
 * weekly reward stays scoped per week (one grant per weekId).
 */
async function syncPropRewards(uid: string, body: any, now: number, res: any) {
  const eco = (await rtdb().ref(`economy/${uid}`).get()).val() || {};
  const level = levelForXp(Number(eco.xp) || 0);
  const defs = AUTO_PROP_REWARDS.filter((d) => !body?.rewardId || d.id === String(body.rewardId));
  if (!defs.length) throw new HttpError(400, "BAD_REWARD", "Unknown reward");
  const granted: { rewardId: string; accountId: string }[] = [];
  for (const def of defs) {
    if (level < def.minLevel) continue;
    const accountId = await autoGrantPropReward(uid, def, eco, now);
    if (accountId) granted.push({ rewardId: def.id, accountId });
  }
  return res.status(200).json({
    ok: true,
    granted: granted.length > 0,
    status: granted.length ? "granted" : "already",
    grantedNow: granted,
    level,
  });
}

export default handle(async (req, res) => {
  assertPost(req);
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const action = String(body.action || req.query?.action || "claim");

  if (action === "trader-pass") {
    const user = await requireUser(req);
    const operation = String(body.operation || "state");
    if (operation === "state") {
      return res.status(200).json({ ok: true, pass: await getTraderPassState(user.uid) });
    }
    if (operation === "claim") {
      const level = Number(body.level);
      return res.status(200).json(await claimTraderPassReward(user.uid, level));
    }
    if (operation === "celebration-seen") {
      return res.status(200).json(await markTraderPassCelebrationSeen(
        user.uid,
        String(body.seasonId || ""),
        Number(body.level),
      ));
    }
    throw new HttpError(400, "BAD_PASS_ACTION", "Unknown Trader Pass operation");
  }

  if (action === "xp") {
    // P77 — activity XP retired (see header). Stale clients fail loudly.
    throw new HttpError(400, "XP_DISABLED", "Activity XP was retired in Phase 77 — XP now comes from the daily claim, cases, VIP, referrals and prop purchases only.");
  }

  if (action === "prop-reward") {
    const user = await requireUser(req);
    return syncPropRewards(user.uid, body, Date.now(), res);
  }

  // ---------------- P117 — REWARDS TASKS (automatic XP, no approval) --------
  // action=task-list — the signed-in task list (the dispatcher asserts POST
  // for every action; authedFetch always POSTs). On the very
  // first call the idempotent reference seed (the Instagram follow task) is
  // ensured via a transaction, so the task is available for everyone without
  // any owner action; the Owner Panel can edit/deactivate/delete it after.
  // Lists return the SERVER-sanitized TaskDefs only.
  if (action === "task-list") {
    const user = await requireUser(req);
    const now = Date.now();
    // idempotent seed — a transaction so two concurrent first calls can never
    // duplicate the reference task; if the owner already edited/replaced it,
    // the existing node wins untouched.
    const seedRef = rtdb().ref(`tasks/${TASKS.seed.id}`);
    await seedRef.transaction((cur: TaskDef | null) => {
      if (!cur) return { ...sanitizeTask(TASKS.seed, null)!, updatedAt: now };
      // P182 (owner) — the Instagram task URL moved to the .app domain: an
      // existing seed task still pointing at a legacy URL is refreshed IN
      // PLACE (same id, same reward, link migrates) — never recreated.
      if (LEGACY_SEED_URLS.includes(String(cur.url || ""))) {
        return { ...cur, url: TASKS.seed.url, updatedAt: now };
      }
      return undefined;
    });
    const snap = await rtdb().ref("tasks").get();
    const raw = (snap.val() || {}) as Record<string, TaskDef>;
    const tasks = Object.values(raw)
      .filter((t) => t && typeof t === "object")
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    // per-user completion status rides the economy claim markers (the user
    // can already read their own economy) — one node, no extra read rules.
    const eco = (await rtdb().ref(`economy/${user.uid}/xpGrants/task`).get()).val() || {};
    return res.status(200).json({ ok: true, tasks, claimed: eco });
  }

  // action=task-claim — P117.1: the reward is granted AUTOMATICALLY, once per
  // user per task. The XP amount comes from the AUTHORITATIVE tasks/{id}
  // config (never from the request), the award runs through grantXpOnce —
  // the same atomic single-transaction engine every other XP source uses
  // (xpGrants/task/{taskId} marker = the duplicate + concurrent-proof guard).
  if (action === "task-claim") {
    const user = await requireUser(req);
    const taskId = String(body?.taskId || "");
    if (!/^[a-z0-9][a-z0-9-]{2,48}$/.test(taskId)) {
      throw new HttpError(400, "BAD_TASK", "Unknown task");
    }
    const now = Date.now();
    const task = (await rtdb().ref(`tasks/${taskId}`).get()).val() as TaskDef | null;
    if (!task || typeof task !== "object") throw new HttpError(404, "TASK_NOT_FOUND", "Unknown task");
    if (task.active !== true) throw new HttpError(403, "TASK_INACTIVE", "This task is not active");
    const reward = Math.round(Number(task.xp) || 0);
    if (reward <= 0) throw new HttpError(409, "TASK_BROKEN", "Task reward misconfigured");

    const grant = await grantXpOnce(rtdb(), user.uid, "task", taskId, reward, now, async (entry) => logLedger(entry));
    if (!grant.granted) {
      // grantXpOnce never awards twice — conflict/already_granted both land here
      return res.status(200).json({ ok: true, granted: false, reason: "already_claimed" });
    }
    // stats mirror for the Owner Panel (non-fatal: the XP grant is already
    // committed and marked, so a stats failure can never double-award)
    await rtdb().ref(`taskClaims/${taskId}/${user.uid}`).set({ at: now, xp: grant.gained }).catch(() => {});
    // P155 — task completed (normal priority, idempotent by taskId — the
    // grant marker above already prevents a second award).
    void pushNotif(rtdb(), user.uid, `task_${taskId}`, {
      category: "rewards",
      priority: "normal",
      title: `Task completed — +${grant.gained} XP`,
      body: grant.levelUp ? `You completed "${task.title || taskId}" and leveled up to ${grant.level}.` : `You completed "${task.title || taskId}".`,
      url: "/rewards",
      at: now,
    });
    return res.status(200).json({
      ok: true,
      granted: true,
      gained: grant.gained,
      xp: grant.xp,
      level: grant.level,
      levelUp: grant.levelUp,
    });
  }

  // P184 (owner) — LIFETIME PROFIT PRESTIGE: the client calls this on app
  // open. Grants every due tier exactly once and returns the tier states —
  // NEVER the qualification amounts (secrecy rule, shared/prestige.ts).
  if (action === "prestige-sync") {
    const user = await requireUser(req);
    const tiers = await syncPrestigeUnlocks(user.uid);
    return res.status(200).json({ ok: true, tiers });
  }

  if (action === "title-equip") {
    // P76 — level titles replace badges. Equipping is SERVER-VALIDATED: the
    // title unlocks only at its level (server-authoritative economy.xp), and
    // the matching frame is written to the server-owned frames/{uid} node the
    // profile renderer consumes.
    const user = await requireUser(req);
    const titleId = String(body?.titleId || "");
    // P184 (owner) — PRESTIGE titles ride the same action: ownership comes
    // from the prestige grant marker (server-gated), not from the level
    const prestigeTier = prestigeTierByTitle(titleId);
    if (prestigeTier) {
      if (!(await prestigeUnlocked(user.uid, prestigeTier.id))) {
        throw new HttpError(403, "TITLE_LOCKED", "This prestige title is not unlocked yet");
      }
      await rtdb().ref(`economy/${user.uid}/equippedTitle`).set(titleId);
      await logLedger({ type: "title_equip", uid: user.uid, titleId, frame: null, prestige: prestigeTier.id });
      return res.status(200).json({ ok: true, titleId, frame: null, prestige: prestigeTier.id });
    }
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
  // P183 (owner) — the daily boost is TIER-aware: Pro 1.2× / Pro+ 1.5× /
  // Premium 2× (ceo rides Premium, admins keep the legacy Pro+ level)
  const dailyTier = isVip
    ? (p?.ceo === true ? "premium" as const : adminFlag.val() === true ? "pro_plus" as const : tierForPlanValue(typeof p?.premiumPlan === "string" ? p.premiumPlan : null))
    : null;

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
      // P174 (owner) — VIP/Premium users earn the daily XP at 1.5× (verified
      // server-side above via isVipActive + admin flag); non-VIP stays 1.0×.
      // This is the ONLY boost point for the daily source — the daily XP
      // deliberately never routes through grantXpOnce, so no double
      // multiplication is possible (see shared/xp.ts boostedXp contract).
      const prevXp = Number(eco.xp) || 0;
      const prevLevel = levelForXp(prevXp);
      const gainedXp = boostedXp(XP_RULES.dailyClaim.xp, isVip);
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
        xpGrants: { ...(eco.xpGrants || {}), daily: { ...(eco.xpGrants?.daily || {}), [today]: { xp: gainedXp, at: now, day: today, mult: isVip ? VIP_XP_MULTIPLIER : 1 } } },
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
    await autoGrantPropRewards(user.uid, economy, Date.now());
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
  await autoGrantPropRewards(user.uid, economy, Date.now());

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
