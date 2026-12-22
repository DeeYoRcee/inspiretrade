/**
 * POST /api/referral?action=info|apply
 *
 * Referral system. Each user gets a unique referral code (created lazily on
 * first `info` call). A NEW account can apply a code exactly once:
 *   NO rewards are granted — the code only records who invited whom
 *   (per product decision: neither INSP nor cases for referrals).
 *
 * All writes go through the Admin SDK (clients never touch referral nodes —
 * no database.rules.json changes needed).
 *
 * RTDB layout:
 *   referrals/{uid} = { code, createdAt, count, lastInviteAt,
 *                       referredBy?, referredByCode?, referredAt? }
 *   refCodes/{CODE} = uid            (code → owner lookup)
 */
import { handle, requireUser, rtdb, HttpError, logLedger, adminAuth } from "../lib/firebase.ts";
import { referralClaimVerdict, ATTRIBUTION_WINDOW_MS } from "../../../shared/referral.ts";
import { REFERRAL_MILESTONES } from "../lib/fragments.ts";
import { grantXpOnce } from "../lib/xp-server.ts";
import { XP_RULES } from "../../../shared/xp.ts";
// PHASE 101 — partner program rides the SAME dispatcher (Vercel Hobby = 12
// functions max): user-facing partner actions + the PUBLIC click recorder.
import {
  partnerInfo, partnerApply, partnerWithdraw, recordPartnerClick,
  promoCheck, partnerPromoSet,
} from "./partner.ts";
// P181 (owner) — partner promo banner storage (content-addressed, own-code-only)
import { partnerBannerSave } from "./partner-banner.ts";
// P184 (owner) — partner promo banner AI GENERATION (image model, art-directed prompts)
import { partnerBannerGenerate } from "./partner-banner-generate.ts";

const BONUS_NEW = 0; // no INSP for the invited user (unchanged)
const REFERRAL_CASES = 0; // no Inspire Cases for the REFERRER (milestones still pay)
/** P90.4 (owner) — every VALID referral grants the invited (new) user exactly
 *  1 Inspire case, credited the moment the referral is claimed atomically. */
const NEW_USER_CASES = 1;

// Phase 32 — referral milestones. One-time rewards for reaching an invited
// count; claimed explicitly from the Wallet page. A tier can be claimed only
// when the referrer's count has REACHED the threshold; everything is
// transactional (referralMilestones/{uid}/{tier} = true) and ledgered.


// Unambiguous alphabet (no 0/O, 1/I/L confusion) — codes are shown in URLs.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode(): string {
  let s = "";
  for (let i = 0; i < 7; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function bodyCode(req: any): string {
  const url = new URL(req.url || "/", "http://localhost");
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  return String(body?.code || url.searchParams.get("code") || "").trim().toUpperCase();
}

/** PHASE 101.1 — the stored capture time the client sends with the claim. */
function bodyClickedAt(req: any): number | null {
  const url = new URL(req.url || "/", "http://localhost");
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const raw = Number(body?.clickedAt ?? url.searchParams.get("clickedAt")) || 0;
  return raw > 0 ? raw : null;
}

/** Get (or lazily create) the caller's referral code. */
async function ensureCode(uid: string): Promise<string> {
  const nodeRef = rtdb().ref(`referrals/${uid}`);
  const existing = (await nodeRef.get()).val();
  if (existing?.code) return String(existing.code);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const codeVal = (await rtdb().ref(`refCodes/${code}`).get()).val();
    if (codeVal && codeVal !== uid) continue; // collision — try again

    const tx = await nodeRef.transaction((cur: any) => {
      if (cur?.code) return cur; // lost the race — keep the existing code
      return { ...(cur || {}), code, createdAt: Date.now() };
    });
    const committedCode = tx?.snapshot?.val?.()?.code;
    if (!tx.committed || !committedCode) continue;
    // Point the code at this user (overwrite only our own stale entry).
    if (codeVal !== uid) await rtdb().ref(`refCodes/${committedCode}`).set(uid);
    return String(committedCode);
  }
  throw new HttpError(500, "CODE_GEN_FAILED", "Could not create a referral code, try again");
}

/**
 * P120 — the FINANCIAL referral-claim core, extracted verbatim from the
 * `apply` branch so the behavioral tests can drive the REAL attribution +
 * reward logic with an injected db (production passes rtdb()). Semantics are
 * unchanged: code → referrer lookup, self-referral block, the PHASE 101.1
 * 30-day click→registration window, the atomic once-per-account referredBy
 * claim (unique claim token — duplicates/replays lose), the referrer counter
 * and the P90.4 one-Inspire-case grant to the INVITED user. The caller
 * performs the non-financial side effects (ledger, XP) after a win.
 */
export async function referralApplyCore(db: any, args: {
  uid: string;
  code: string;
  clickedAt: number | null;
  accountCreatedAt: number;
}): Promise<{ ok: true; referrerUid: string }> {
  const { uid, code } = args;
  const referrerUid = (await db.ref(`refCodes/${code}`).get()).val();
  if (!referrerUid || typeof referrerUid !== "string") {
    throw new HttpError(404, "CODE_NOT_FOUND", "Referral code not found");
  }
  if (referrerUid === uid) {
    throw new HttpError(400, "SELF_REFERRAL", "You cannot use your own referral code");
  }

  // PHASE 101.1 — the agreed 30-day attribution window, SERVER-enforced:
  //  • registration must have happened within 30 days of the stored click
  //    (measured on the ACCOUNT CREATION TIME, not on this call — a retry
  //    after a transient failure never loses the referral);
  //  • an account that already existed before the click can never claim
  //    (no retroactive attribution). Legacy clients that send no clickedAt
  //    keep working — the atomic once-per-account claim still guards all.
  if (args.clickedAt) {
    const verdict = referralClaimVerdict({ clickedAt: args.clickedAt, accountCreatedAt: args.accountCreatedAt });
    if (!verdict.ok) {
      if (verdict.reason === "expired") {
        throw new HttpError(410, "REFERRAL_EXPIRED", "This referral link expired (30-day window)");
      }
      throw new HttpError(409, "REFERRAL_RETROACTIVE", "This account existed before the referral click");
    }
  }

  // Claim the referral atomically on the new user's node. The unique claim
  // token makes the win detectable: only the writer's snapshot carries it.
  const now = Date.now();
  const claimToken = `${now}-${Math.floor(Math.random() * 1e9)}`;
  const tx = await db
    .ref(`referrals/${uid}`)
    .transaction((cur: any) => {
      if (cur?.referredBy) return cur; // already referred — no-op (token stays old)
      return { ...(cur || {}), referredBy: referrerUid, referredByCode: code, referredAt: now, claimToken };
    });
  const after = tx?.snapshot?.val?.() || {};
  if (!tx.committed || after.claimToken !== claimToken) {
    throw new HttpError(409, "ALREADY_REFERRED", "This account already has a referrer");
  }

  // NO bonuses — rewards are disabled. Only the relationship is recorded
  // (referredBy on the new user's node + count on the referrer's node).
  await db
    .ref(`referrals/${referrerUid}`)
    .transaction((cur: any) => ({
      ...(cur || {}),
      count: (cur?.count || 0) + 1,
      lastInviteAt: now,
    }));
  // P90.4 (owner) — the invited user receives 1 Inspire case immediately:
  // the atomic referredBy claim above already guarantees this runs exactly
  // once per new account (self-referrals, duplicates and replays are blocked)
  if (NEW_USER_CASES > 0) {
    await db
      .ref(`economy/${uid}/cases`)
      .transaction((cur: any) => (Number(cur) || 0) + NEW_USER_CASES);
  }
  return { ok: true, referrerUid };
}

export default handle(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const action = url.searchParams.get("action") || "info";

  // PHASE 101 — public click recorder: the visitor's browser pings it when a
  // partner link (?ref=CODE) lands. No auth, no PII — only the aggregate
  // counter on the code. Must run BEFORE requireUser (no token on first visit).
  if (action === "partner-click") {
    if (req.method !== "GET" && req.method !== "POST") {
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "GET or POST only");
    }
    return recordPartnerClick(req, res);
  }

  // P175 — PUBLIC promo-code availability check for the registration form
  // (the visitor has no auth token yet). Existence + public name only — it
  // can never write anything; attribution stays in the authed apply pipeline.
  if (action === "promo-check") {
    if (req.method !== "GET" && req.method !== "POST") {
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "GET or POST only");
    }
    return promoCheck(req, res);
  }

  // info is called with GET (authedFetch without body); apply via POST.
  if (req.method !== "GET" && req.method !== "POST") {
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "GET or POST only");
  }
  const user = await requireUser(req);

  if (action === "info") {
    const code = await ensureCode(user.uid);
    const node = (await rtdb().ref(`referrals/${user.uid}`).get()).val() || {};
    const claimed = (await rtdb().ref(`referralMilestones/${user.uid}`).get()).val() || {};
    return res.status(200).json({
      ok: true,
      code,
      invited: node.count || 0,
      earned: node.earned || 0,
      referredByCode: node.referredByCode || null,
      bonuses: { new: BONUS_NEW, referrerCase: REFERRAL_CASES, newUserCases: NEW_USER_CASES },
      milestones: REFERRAL_MILESTONES,
      claimedMilestones: Object.keys(claimed).filter((k) => claimed[k] === true).map(Number),
    });
  }

  // Phase 32: claim a referral milestone tier (one-time, atomic). The grant
  // rides INSIDE the economy transaction and is validated by a unique token
  // landing in the node — concurrent claims of the same tier cannot double-
  // grant (the loser's token never lands, so it must not credit anything).
  if (action === "milestone") {
    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
    const tierIdx = Number(body?.tier);
    const tier = REFERRAL_MILESTONES[tierIdx];
    if (!tier) throw new HttpError(400, "BAD_TIER", "Unknown milestone tier");
    const node = (await rtdb().ref(`referrals/${user.uid}`).get()).val() || {};
    if ((node.count || 0) < tier.invited) {
      throw new HttpError(409, "NOT_REACHED", `You need ${tier.invited} invited users to claim this reward`);
    }
    const token = `${user.uid}-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const now = Date.now();
    const ecoTx = await rtdb()
      .ref(`economy/${user.uid}`)
      .transaction((eco: any) => {
        const e = { ...(eco || {}) };
        const milestones = { ...((e as any).milestones || {}) };
        const existing = milestones[tierIdx];
        if (existing?.claimed === true) return e; // no-op — already claimed (token differs)
        milestones[tierIdx] = { claimed: true, token, at: now };
        return {
          ...e,
          milestones,
          coins: (e.coins || 0) + tier.insp,
          cases: (e.cases || 0) + tier.cases,
          goldCases: (e.goldCases || 0) + tier.goldCases,
          // P84.1 — Trading Case bonus (25-ref tier and up)
          tradingCases: (e.tradingCases || 0) + (tier.tradingCases || 0),
          updatedAt: now,
        };
      });
    const after = ecoTx?.snapshot?.val?.() || {};
    const won = ecoTx.committed && (after as any)?.milestones?.[tierIdx]?.token === token;
    if (!won) {
      throw new HttpError(409, "ALREADY_CLAIMED", "This milestone reward has already been claimed");
    }
    await logLedger({ type: "referral_milestone", uid: user.uid, tier: tierIdx, invited: tier.invited, cases: tier.cases, goldCases: tier.goldCases, tradingCases: tier.tradingCases || 0, insp: tier.insp });
    return res.status(200).json({ ok: true, tier: tierIdx, reward: { cases: tier.cases, goldCases: tier.goldCases, insp: tier.insp } });
  }

  if (action === "apply") {
    const code = bodyCode(req);
    if (!/^[A-Z0-9]{4,10}$/.test(code)) {
      throw new HttpError(400, "BAD_CODE", "Invalid referral code format");
    }
    // P120 — the referrer lookup + self-referral block live in referralApplyCore.

    // PHASE 101.1 — the agreed 30-day attribution window, SERVER-enforced:
    //  • registration must have happened within 30 days of the stored click
    //    (measured on the ACCOUNT CREATION TIME, not on this call — a retry
    //    after a transient failure never loses the referral);
    //  • an account that already existed before the click can never claim
    //    (no retroactive attribution). Legacy clients that send no clickedAt
    //    keep working — the atomic once-per-account claim still guards all.
    const clickedAt = bodyClickedAt(req);
    // P120 — accountCreatedAt is resolved HERE (the admin-SDK account fact)
    // and handed to referralApplyCore, which owns the 30-day window verdict
    // with the exact same error codes as before (REFERRAL_EXPIRED 410 /
    // REFERRAL_RETROACTIVE 409).
    let accountCreatedAt = Date.now();
    if (clickedAt) {
      try {
        const rec = await adminAuth().getUser(user.uid);
        accountCreatedAt = new Date(rec.metadata.creationTime).getTime();
      } catch { /* creationTime unavailable — treat as fresh (window still checked) */ }
    }

    // Claim the referral atomically on the new user's node. P101.1 FIX: the
    // old "value-returning no-op" pattern could NOT distinguish a real win
    // from a no-op re-apply of the SAME code (RTDB commits no-ops with
    // committed=true and the snapshot already holds this referrer) — a
    // repeated apply re-ran the counter + case grant. A unique claim token
    // makes the win detectable: only the writer's snapshot carries it.
    // P120 — the FINANCIAL claim core (code→referrer, self-referral block,
    // 30-day window, atomic referredBy claim + referrer counter + the
    // invited user's 1 Inspire case) moved verbatim into referralApplyCore
    // so the behavioral tests drive the REAL logic with an injected db.
    const core = await referralApplyCore(rtdb(), { uid: user.uid, code, clickedAt, accountCreatedAt });
    const referrerUid = core.referrerUid;
    await logLedger({
      type: "referral_apply",
      newUid: user.uid,
      referrerUid,
      code,
      bonusNew: BONUS_NEW,
      referralCases: REFERRAL_CASES,
      newUserCases: NEW_USER_CASES,
    });

    // P76 — each VALID completed referral grants the referrer +20 XP, once
    // per referred user (the atomic referredBy claim above already blocked
    // self-referrals, duplicate accounts and replays; refKey = referred uid).
    await grantXpOnce(rtdb(), referrerUid, "referral", user.uid, XP_RULES.referral.xp, Date.now(), (e) => logLedger(e as any)).catch(() => {});

    // P175 — promo-specific registration counter (the partner dashboard's
    // "registrations via promo code" stat). The generic referrals/{uid}/count
    // already includes every attribution (link AND promo); this only splits
    // the promo view. Stat only — a failure must never block attribution.
    try {
      const promo = (await rtdb().ref(`partners/${referrerUid}/promoCode`).get()).val() as any;
      if (promo?.code === code) {
        await rtdb().ref(`partners/${referrerUid}/counters/promoRegistrations`).transaction((c: any) => (Number(c) || 0) + 1);
      }
    } catch { /* stat only */ }

    return res.status(200).json({ ok: true, bonusNew: BONUS_NEW, referralCases: REFERRAL_CASES });
  }

  // PHASE 101 — partner program (user-facing): status + dashboard, apply,
  // commission withdrawal. See ./partner.ts for the implementation.
  if (action === "partner-info") return partnerInfo(req, res, user);
  if (action === "partner-apply") return partnerApply(req, res, user);
  if (action === "partner-withdraw") return partnerWithdraw(req, res, user);
  if (action === "partner-promo-set") return partnerPromoSet(req, res, user);
  if (action === "partner-banner-save") return partnerBannerSave(req, res, user);
  // P184 (owner) — REAL AI artwork generation (see ./partner-banner-generate.ts)
  if (action === "partner-banner-generate") return partnerBannerGenerate(req, res, user);

  throw new HttpError(400, "BAD_ACTION", "Unknown referral action (use info|apply|promo-check|partner-info|partner-apply|partner-withdraw|partner-promo-set|partner-banner-save|partner-banner-generate)");
});
