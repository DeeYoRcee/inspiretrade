/**
 * POST /api/admin?action=grant-vip   (owner only)
 * Body: { uid?: string, username?: string, vip: boolean, plan?: string }
 * Phase 34: the owner grants (or revokes) VIP membership to anyone. Sets the
 * profile flags every VIP check already reads: isPremium + premiumPlan (+vip).
 * Written through the admin SDK, so RTDB rules do not apply.
 */
import { HttpError, assertPost, handle, logLedger, requireAdmin, rtdb } from "../lib/firebase";
import { grantXpOnce } from "../lib/xp-server";
import { XP_RULES } from "../../../shared/xp";
import { TIER_USERNAME_CAP, type VipTier } from "../../../shared/plan-benefits.ts";

/** P187 R1 — the grantable tiers (the owner gifts the SAME plans as the shop). */
const TIERS: VipTier[] = ["pro", "pro_plus", "premium"];

export default handle(async (req, res) => {
  assertPost(req);
  const admin = await requireAdmin(req);

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const vip = body.vip === true || body.vip === "true";
  // P64R4 user request — owner grants now carry a VISIBLE duration:
  // monthly = 30 days, yearly = 365 days, anything else = open-ended
  // (premiumUntil is enforced reactively by the verify endpoint).
  const PLAN_DAYS: Record<string, number> = { monthly: 30, yearly: 365 };
  const plan = String(body.plan || "").trim().slice(0, 40) || (vip ? "owner-grant" : "");
  const grantDays = PLAN_DAYS[plan] ?? 0;
  const premiumUntil = vip && grantDays > 0 ? Date.now() + grantDays * 86_400_000 : null;
  // P187 R1 — the owner names the TIER (pro | pro_plus | premium): the profile
  // then reads exactly like a purchased plan (premiumPlan=tier, the same
  // username cap, premiumSource="owner"), so every tier-gated surface
  // (multi-chart layouts, cases, themes) unlocks identically.
  const tierRaw = String(body.tier || "").trim();
  const tier = TIERS.includes(tierRaw as VipTier) ? (tierRaw as VipTier) : null;
  const premiumPlan = tier ?? (vip ? plan : null);
  const premiumInterval = tier && (plan === "monthly" || plan === "yearly") ? plan : null;
  const usernameCap = tier ? TIER_USERNAME_CAP[tier] : null;

  let targetUid = String(body.uid || "").trim();
  let targetEmail = "";
  if (!targetUid) {
    const username = String(body.username || "").trim().toLowerCase();
    if (!username) throw new HttpError(400, "MISSING_TARGET", "Provide uid or username");
    const resolved = (await rtdb().ref(`usernames/${username}`).once("value")).val();
    if (typeof resolved !== "string" || !resolved) {
      throw new HttpError(404, "USER_NOT_FOUND", `No user with username "${username}"`);
    }
    targetUid = resolved;
  }
  try {
    targetEmail = String((await rtdb().ref(`users/${targetUid}/email`).once("value")).val() || "");
  } catch { /* email is optional info for the ledger */ }

  // P89 — revoking VIP takes the membership frame with it, immediately
  if (!vip) {
    try {
      const frSnap = await rtdb().ref(`frames/${targetUid}`).get();
      if (frSnap.val()?.frame === "vip") await rtdb().ref(`frames/${targetUid}`).remove();
    } catch { /* frame sweep is best-effort */ }
  }
  await rtdb().ref(`users/${targetUid}/profile`).update({
    isPremium: vip,
    premiumPlan: vip ? premiumPlan : null,
    vip,
    premiumSince: vip ? Date.now() : null,
    premiumSource: vip && tier ? "owner" : null,
    premiumInterval: vip ? premiumInterval : null,
    usernameCap: vip ? usernameCap : null,
    // null clears a previous duration on revoke or on a permanent grant
    premiumUntil,
  });

  // P101.1 user request — premium granted by the OWNER (the "gift" path)
  // earns the SAME first-time +500 XP as a Whop purchase: grantXpOnce's
  // lifetime xpGrants/vip_first marker means whichever path reaches premium
  // first pays once and only once (re-gifts, renewals and refund→re-buy
  // sequences can never farm it again).
  if (vip) {
    await grantXpOnce(rtdb(), targetUid, "vip_first", "first", XP_RULES.vipFirst.xp, Date.now(), (e) => logLedger(e as any)).catch(() => { /* XP must never break the grant */ });
  }
  await logLedger({
    type: "admin_grant_vip",
    target: targetUid,
    email: targetEmail,
    vip,
    plan,
    tier,
    grantDays,
    premiumUntil,
    by: admin.email || admin.uid,
  });

  res.status(200).json({ ok: true, targetUid, vip, plan, tier, grantDays, premiumUntil });
});

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
