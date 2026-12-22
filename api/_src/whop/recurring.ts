/**
 * P183 (owner) — PREMIUM RECURRING 500 XP (Premium tier only).
 *
 * The owner rule: Premium subscribers receive 500 XP EVERY MONTH of active
 * entitlement — monthly subscribers on each renewal cycle, yearly subscribers
 * every month even though they pay annually. The first recurring grant lands
 * one month after the subscription start, then monthly while the subscription
 * stays entitled. Pro / Pro+ never receive it.
 *
 * Mechanics (server-side only, no cron exists — this is deliberately LAZY):
 * the accrual runs on every trusted entitlement touchpoint (verified webhook
 * events + the /api/whop?action=verify self-heal). For a Premium membership
 * it computes every monthly anchor that has passed (shared pure engine
 * computePremiumPeriods — calendar-month anchors from the purchase date,
 * capped at the cancellation/expiry moment for revoked subscriptions) and
 * grants each due period through grantXpOnce with the idempotency key
 *   economy/{uid}/xpGrants/premium_recurring/{membershipId}:p{i}
 * so a period can only ever pay ONCE per subscription id — webhook retries,
 * verify races and repeated page visits can never double-grant. A canceled /
 * expired membership accrues nothing (and stops accruing from the cancel
 * moment).
 */
import { rtdb, logLedger } from "../lib/firebase.ts";
import { grantXpOnce } from "../lib/xp-server.ts";
import { computePremiumPeriods, PREMIUM_RECURRING_XP } from "../../../shared/plan-benefits.ts";

export interface RecurringMembershipRef {
  membershipId: string;
  tier: string | null;
  valid: boolean;
  status?: string | null;
  canceledAt?: string | number | null;
  /** first-seen/purchase timestamp (epoch ms) — written by webhook + verify */
  subscribedAt?: number | null;
  renewalPeriodStart?: string | null;
}

/**
 * Accrue the due monthly Premium periods for one membership. Returns the
 * number of periods actually credited (0 = nothing due / not Premium).
 */
export async function grantPremiumRecurringXp(uid: string, m: RecurringMembershipRef): Promise<number> {
  if (!m || m.tier !== "premium" || m.valid !== true || !m.membershipId) return 0;
  const start = Number(m.subscribedAt) || 0;
  if (!start) return 0;

  // the accrual window closes at the moment the entitlement ended
  // (cancellation/expiry) — an active membership accrues up to now
  let end = Date.now();
  if (m.valid !== true || String(m.status || "") === "canceled" || String(m.status || "") === "expired") {
    const c = m.canceledAt ? Date.parse(String(m.canceledAt)) : NaN;
    end = Number.isFinite(c) ? c : end;
  }

  const periods = computePremiumPeriods(start, end);
  let credited = 0;
  for (const i of periods) {
    try {
      const res = await grantXpOnce(rtdb(), uid, "premium_recurring", `${m.membershipId}:p${i}`, PREMIUM_RECURRING_XP, Date.now(), (e) => logLedger(e as Record<string, unknown>));
      if (res.granted) credited += 1;
    } catch {
      // a failed period grant is retried on the next touchpoint — the
      // marker is only written on success, so nothing can double-pay
    }
  }
  if (credited > 0) {
    await logLedger({ type: "premium_recurring_accrual", uid, membershipId: m.membershipId, periods: credited, xp: credited * PREMIUM_RECURRING_XP, at: Date.now() }).catch(() => { });
  }
  return credited;
}
