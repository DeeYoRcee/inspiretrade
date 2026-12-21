/**
 * P45 §4/§5/§6 — POST /api/whop?action=verify
 *
 * Server-side membership verification for the LOGGED-IN user:
 *  - the caller's uid comes from a verified Firebase ID token (the client
 *    body uid is ignored) — nobody can verify someone else's entitlement;
 *  - matches Whop memberships by checkout-session metadata (firebaseUid)
 *    OR by the verified account email — the fallback for payments made
 *    through the direct official checkout links;
 *  - when a valid membership is found the entitlement is PERSISTED to
 *    Firebase (self-heal for the "webhook has not arrived yet" case) and
 *    the full subscription detail is returned for the UI;
 *  - a whop-sourced entitlement whose membership has disappeared is revoked
 *    here (only when the Whop API answered successfully — API failures
 *    never revoke). Admin-granted and legacy-lifetime users carry no
 *    whop-source marker and are never touched by this path.
 */
import Whop from "@whop/sdk";
import { requireUser, rtdb, logLedger, HttpError } from "../lib/firebase";
import { grantVipFirstXpOnce } from "../lib/xp-server";
import { grantVipWelcomeBundle } from "./welcome";
import { grantPremiumRecurringXp } from "./recurring";
import { TIER_USERNAME_CAP, TIER_INITIAL_XP } from "../../../shared/plan-benefits";
import {
 PREMIUM_PRODUCT_ID, decideEntitlement, isPremiumMembership,
 extractUidCandidates, extractEmail, type MembershipLike,
 resolvePlanMeta } from "./webhook-core";

const COMPANY_ID = process.env.WHOP_COMPANY_ID || "biz_lYc5Z0SFSvie4m";

/** collect every valid premium membership for the company (all pages) */
async function listValidMemberships(whop: Whop): Promise<MembershipLike[]> {
  const out: MembershipLike[] = [];
  const memberships = await (whop as any).memberships.list({
    company_id: COMPANY_ID,
    product_id: PREMIUM_PRODUCT_ID,
    valid: true,
  });
  for await (const m of memberships) {
    if (m) out.push(m as MembershipLike);
  }
  return out;
}

function matchesUser(m: MembershipLike, uid: string, email: string | undefined): boolean {
  const byMeta = extractUidCandidates(m).includes(uid);
  const byEmail = !!email && !!extractEmail(m) && extractEmail(m) === String(email).trim().toLowerCase();
  return byMeta || byEmail;
}

/** P201 — Whop serves timestamps as ISO 8601 strings (older payloads as epoch
 *  seconds); the balance/admin path stores epoch ms. Normalize every inbound
 *  timestamp to epoch ms; unparsable values stay null — never fabricated.
 *  Numbers below 1e12 are epoch SECONDS (until year 33658) and get ×1000. */
function isoOrMsToMs(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v > 1e12 ? v : v * 1000;
  if (typeof v === "string" && v) { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  return null;
}

/** P201 — the historical purchase date wins: seed from Whop's real
 *  subscribed_at only when nothing is stored yet; "now" is the last resort
 *  for a genuinely new activation whose original date is unavailable. */
function resolveSubscribedAt(storedMs: number | null, whopSub: unknown, nowMs: number): number | null {
  return storedMs ?? isoOrMsToMs(whopSub) ?? nowMs;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ isPremium: false, error: "Method not allowed" });
  }

  const user = await requireUser(req).catch((e) => {
    if (e instanceof HttpError) return null;
    throw e;
  });
  if (!user) return res.status(401).json({ isPremium: false, error: "Auth required" });
  const uid = user.uid;
  const email = user.email;

  const db = rtdb();
  const profileSnap = await db.ref(`users/${uid}/profile`).once("value");
  const profile = (profileSnap.val() || {}) as Record<string, unknown>;

  // P191 R4 (owner report: "balance'dan premium oldim, pul yechildi lekin
  // premium berilmayapti") — a LIVE balance-purchased entitlement is
  // AUTHORITATIVE over anything the whop side still says: while
  // premiumSource === "balance" and its premiumUntil is in the future, this
  // endpoint returns the balance tier WITHOUT running the whop re-sync that
  // used to overwrite the profile back to the older whop membership (the
  // exact report of "PRO replaced my just-bought PREMIUM"). Only after the
  // balance entitlement expires does the normal whop sync take over again.
  const balanceOwned = profile.premiumSource === "balance"
    && profile.isPremium === true
    && (!("premiumUntil" in profile) || (Number(profile.premiumUntil) || 0) > Date.now());
  if (balanceOwned) {
    // P194 — surface the real first-purchase timestamp (the balance mirror
    // writes subscribedAt on every balance subscription/renewal)
    const balSub = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
    return res.status(200).json({
      isPremium: true,
      plan: typeof profile.premiumPlan === "string" ? profile.premiumPlan : null,
      interval: typeof profile.premiumInterval === "string" ? profile.premiumInterval : null,
      status: "active",
      premiumSince: typeof profile.premiumSince === "number" ? profile.premiumSince : null,
      currentPeriodEnd: Number(profile.premiumUntil) || null,
      premiumUntil: Number(profile.premiumUntil) || null,
      subscribedAt: typeof balSub?.val?.() === "number" ? balSub.val() : null,
      manageUrl: null,
      source: "balance",
      configured: true,
    });
  }

  const apiKey = process.env.WHOP_API_KEY;
  if (!apiKey) {
    // not configured — trust the persisted profile only, never fabricate
    const ncSub = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
    return res.status(200).json({
      isPremium: profile.isPremium === true,
      plan: typeof profile.premiumPlan === "string" ? profile.premiumPlan : null,
      status: null, currentPeriodEnd: null, manageUrl: null,
      subscribedAt: typeof ncSub?.val?.() === "number" ? ncSub.val() : null,
      premiumSince: typeof profile.premiumSince === "number" ? profile.premiumSince : null,
      // PHASE 103 — the owner-facing exact expiry: admin grants carry
      // premiumUntil (30/365 days); surface it so Get Premium can show the
      // precise date+time the VIP access ends.
      premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
      source: profile.premiumSource === "whop" ? "whop" : "admin",
      configured: false,
    });
  }

  try {
    const whop = new Whop({ apiKey });
    const memberships = await listValidMemberships(whop);
    const mine = memberships.filter((m) => matchesUser(m, uid, email));

    if (mine.length > 0) {
      // prefer the most recently updated membership
      const best = mine.sort((a, b) => String((b as any).updated_at ?? "").localeCompare(String((a as any).updated_at ?? "")))[0];
      const decision = decideEntitlement(best);
      // P183 (owner) — resolve the TIER + interval + accrue the Premium
      // recurring monthly reward on every verified touchpoint
      const meta = await resolvePlanMeta(whop, best.plan?.id).catch(() => ({ tier: "pro" as const, interval: null }));
      const nowMs = Date.now();
      const prevSubSnap = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
      const storedSub = typeof prevSubSnap?.val?.() === "number" ? prevSubSnap.val() : null;
      // P201 — the REAL purchase timestamp (Whop subscribed_at, ISO 8601)
      // seeds the record only when no historical value exists; an existing
      // date is never overwritten by the verify/webhook contact time.
      const subscribedAt = resolveSubscribedAt(storedSub, (best as any).subscribed_at, nowMs);
      const sinceSnap = await db.ref(`users/${uid}/profile/premiumSince`).once("value");
      const since = typeof sinceSnap.val() === "number" ? sinceSnap.val() : Date.now();
      await db.ref(`whopMemberships/${uid}`).update({
        membershipId: best.id,
        planId: best.plan?.id ?? null,
        planKey: decision.planKey,
        tier: meta.tier,
        interval: meta.interval,
        status: decision.status,
        valid: decision.grant,
        cancelAtPeriodEnd: best.cancel_at_period_end === true,
        canceledAt: best.canceled_at ?? null,
        renewalPeriodStart: best.renewal_period_start ?? null,
        renewalPeriodEnd: best.renewal_period_end ?? null,
        manageUrl: best.manage_url ?? null,
        email: extractEmail(best),
        lastEvent: "verify_sync",
        subscribedAt,
        updatedAt: nowMs,
      });
      await db.ref(`users/${uid}/profile`).update({
        isPremium: true,
        premiumPlan: meta.tier,
        premiumInterval: meta.interval ?? null,
        premiumSince: since,
        premiumSource: "whop",
        whopMembershipId: best.id,
        usernameCap: TIER_USERNAME_CAP[meta.tier],
      });
      // P64R + P183 — tier-based welcome bundle + tier initial XP
      await grantVipWelcomeBundle(uid, best.id, meta.tier).catch(() => { /* non-fatal */ });
      await grantVipFirstXpOnce(db, uid, meta.tier, nowMs, (e) => logLedger(e as any)).catch(() => { /* non-fatal */ });
      // P183 — the Premium recurring 500 XP/month accrual (lazy, idempotent)
      await grantPremiumRecurringXp(uid, { membershipId: best.id, tier: meta.tier, valid: true, status: decision.status, canceledAt: best.canceled_at ?? null, subscribedAt, renewalPeriodStart: best.renewal_period_start ?? null }).catch(() => { /* non-fatal */ });
      return res.status(200).json({
        isPremium: true,
        plan: meta.tier,
        interval: meta.interval,
        status: decision.status,
        premiumSince: since,
        // P201 — normalized to epoch ms here (Whop serves ISO 8601) so every
        // branch returns the same unit; null stays null, never invented
        currentPeriodEnd: isoOrMsToMs(best.renewal_period_end),
        premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
        subscribedAt,
        manageUrl: best.manage_url ?? null,
        source: "whop",
        configured: true,
      });
    }

    // no valid membership found — the API answered successfully, so this is
    // authoritative. Only whop-sourced RECURRING entitlements auto-revoke;
    // admin grants and legacy lifetime memberships carry no marker.
    const whopOwned = profile.premiumSource === "whop"
      && typeof profile.whopMembershipId === "string"
      && profile.whopMembershipId !== "";
    // P183 — the whop-owned recurring set includes the NEW tier values
    const recurring = ["monthly", "yearly", "pro", "pro_plus", "premium"].includes(String(profile.premiumPlan || ""));
    if (whopOwned && recurring && profile.isPremium === true) {
      await db.ref(`users/${uid}/profile`).update({ isPremium: false });
      await db.ref(`whopMemberships/${uid}`).update({ valid: false, status: "missing", lastEvent: "verify_sync_revoked", updatedAt: Date.now() });
      await logLedger({ type: "whop_auto_revoke", uid, reason: "verify_no_valid_membership", at: Date.now() });
    }

    // P64R4 — owner grants now carry premiumUntil (30/365 days); expire them
    // reactively here the same way the whop self-heal does (no cron exists).
    const ownerUntil = typeof profile.premiumUntil === "number" ? profile.premiumUntil : 0;
    if (!whopOwned && profile.isPremium === true && ownerUntil > 0 && Date.now() > ownerUntil) {
      await db.ref(`users/${uid}/profile`).update({ isPremium: false, vip: false });
      // P89 — the membership frame cannot outlive the membership: sweep it
      // the moment the grant expires (read-own RTDB listener updates the
      // client instantly; the publish path picks it up on the next save)
      try {
        const frSnap = await db.ref(`frames/${uid}`).get();
        if (frSnap.val()?.frame === "vip") await db.ref(`frames/${uid}`).remove();
      } catch { /* frame sweep is best-effort */ }
      await logLedger({ type: "owner_grant_expired", uid, at: Date.now() });
    }

    // P201 — the persisted-profile fallback still returns the COMPLETE date
    // payload (missing values as null, never omitted): the UI can always
    // distinguish "no data collected" from a hidden field.
    const nmSub = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
    return res.status(200).json({
      isPremium: profile.isPremium === true,
      plan: typeof profile.premiumPlan === "string" ? profile.premiumPlan : null,
      status: null,
      currentPeriodEnd: null,
      premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
      premiumSince: typeof profile.premiumSince === "number" ? profile.premiumSince : null,
      subscribedAt: typeof nmSub?.val?.() === "number" ? nmSub.val() : null,
      manageUrl: null,
      source: profile.premiumSource === "whop" ? "whop" : profile.isPremium === true ? "admin" : null,
      configured: true,
    });
  } catch (error) {
    // Whop API failure — NEVER revoke on it; fall back to the persisted profile
    console.error("Whop membership verification failed:", error);
    // P201 — degraded ≠ dateless: serve the stored dates (Whop API failures
    // used to blank every date row in the UI). Missing values stay null.
    const dgSub = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
    return res.status(200).json({
      isPremium: profile.isPremium === true,
      plan: typeof profile.premiumPlan === "string" ? profile.premiumPlan : null,
      status: null, currentPeriodEnd: null, manageUrl: null,
      premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
      premiumSince: typeof profile.premiumSince === "number" ? profile.premiumSince : null,
      subscribedAt: typeof dgSub?.val?.() === "number" ? dgSub.val() : null,
      source: profile.premiumSource === "whop" ? "whop" : profile.isPremium === true ? "admin" : null,
      configured: true, degraded: true,
    });
  }
}
