#!/usr/bin/env python3
"""P201 — fix VIP subscription date responses (audit-verified minimal fix).

verify.ts: normalize Whop timestamps, seed subscribedAt from the REAL Whop
subscribed_at (never overwriting a stored historical date), and make the
degraded / no-membership branches return the SAME complete date payload as
the healthy branches (missing = null, never omitted, never fabricated).
webhook.ts: same subscribed_at seeding.
MembershipLike: declare subscribed_at.
PremiumPage: missing dates render an honest unavailable state instead of
silently hiding the row."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:110]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- webhook-core.ts: declare subscribed_at ----------
edit("api/_src/whop/webhook-core.ts", [(
"""  renewal_period_start?: string | null;
  renewal_period_end?: string | null;
  manage_url?: string | null;
}""",
"""  renewal_period_start?: string | null;
  renewal_period_end?: string | null;
  subscribed_at?: string | null;
  manage_url?: string | null;
}""")])

# ---------- verify.ts ----------
edit("api/_src/whop/verify.ts", [
    # P201 helper after matchesUser
    ("""function matchesUser(m: MembershipLike, uid: string, email: string | undefined): boolean {
  const byMeta = extractUidCandidates(m).includes(uid);
  const byEmail = !!email && !!extractEmail(m) && extractEmail(m) === String(email).trim().toLowerCase();
  return byMeta || byEmail;
}""",
"""function matchesUser(m: MembershipLike, uid: string, email: string | undefined): boolean {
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
}"""),
    # whop-match branch: seed subscribedAt from best.subscribed_at
    ("""      const nowMs = Date.now();
      const prevSubSnap = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
      const subscribedAt = typeof prevSubSnap?.val?.() === "number" ? prevSubSnap.val() : nowMs;""",
"""      const nowMs = Date.now();
      const prevSubSnap = await db.ref(`whopMemberships/${uid}/subscribedAt`).once("value").catch(() => null);
      const storedSub = typeof prevSubSnap?.val?.() === "number" ? prevSubSnap.val() : null;
      // P201 — the REAL purchase timestamp (Whop subscribed_at, ISO 8601)
      // seeds the record only when no historical value exists; an existing
      // date is never overwritten by the verify/webhook contact time.
      const subscribedAt = resolveSubscribedAt(storedSub, (best as any).subscribed_at, nowMs);"""),
    # whop-match branch response: normalized currentPeriodEnd (P201)
    ("""        premiumSince: since,
        currentPeriodEnd: best.renewal_period_end ?? null,
        premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
        subscribedAt,
        manageUrl: best.manage_url ?? null,
        source: "whop",
        configured: true,
      });""",
"""        premiumSince: since,
        // P201 — normalized to epoch ms here (Whop serves ISO 8601) so every
        // branch returns the same unit; null stays null, never invented
        currentPeriodEnd: isoOrMsToMs(best.renewal_period_end),
        premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
        subscribedAt,
        manageUrl: best.manage_url ?? null,
        source: "whop",
        configured: true,
      });"""),
    # no-valid-membership branch: complete the payload
    ("""    return res.status(200).json({
      isPremium: profile.isPremium === true,
      plan: typeof profile.premiumPlan === "string" ? profile.premiumPlan : null,
      status: null,
      currentPeriodEnd: null,
      premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
      manageUrl: null,
      source: profile.premiumSource === "whop" ? "whop" : profile.isPremium === true ? "admin" : null,
      configured: true,
    });
  } catch (error) {""",
"""    // P201 — the persisted-profile fallback still returns the COMPLETE date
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
  } catch (error) {"""),
    # degraded catch branch: complete the payload
    ("""    console.error("Whop membership verification failed:", error);
    return res.status(200).json({
      isPremium: profile.isPremium === true,
      plan: typeof profile.premiumPlan === "string" ? profile.premiumPlan : null,
      status: null, currentPeriodEnd: null, manageUrl: null,
      premiumUntil: typeof profile.premiumUntil === "number" ? profile.premiumUntil : null,
      source: profile.premiumSource === "whop" ? "whop" : profile.isPremium === true ? "admin" : null,
      configured: true, degraded: true,
    });""",
"""    console.error("Whop membership verification failed:", error);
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
    });"""),
])

# ---------- webhook.ts: same subscribed_at seeding ----------
edit("api/_src/whop/webhook.ts", [(
"""  const prevSnap = await db.ref(`whopMemberships/${uid}/subscribedAt`).get().catch(() => null);
  const subscribedAt = typeof prevSnap?.val?.() === "number" ? prevSnap.val() : now;""",
"""  const prevSnap = await db.ref(`whopMemberships/${uid}/subscribedAt`).get().catch(() => null);
  const prevSub = typeof prevSnap?.val?.() === "number" ? prevSnap.val() : null;
  // P201 — the historical purchase date is never overwritten by the event
  // contact time; Whop's real subscribed_at (ISO 8601) seeds new records.
  const whopSubMs = typeof m.subscribed_at === "string" && m.subscribed_at && !Number.isNaN(Date.parse(m.subscribed_at)) ? Date.parse(m.subscribed_at) : null;
  const subscribedAt = prevSub ?? whopSubMs ?? now;""")])

print("P201 server edits done")
