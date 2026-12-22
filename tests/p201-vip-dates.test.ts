/**
 * P201 — VIP subscription date responses: consistent payloads, real Whop
 * subscribed_at seeding, honest unavailable states in the UI, balance
 * behavior untouched.
 *
 * Repo test convention: source pins (the API handlers need live Firebase env,
 * so behavior is asserted at the source level; the parser behavior was
 * behavior-tested in the P194 phase and its contract is unchanged here).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

const verify = read("../api/_src/whop/verify.ts");
const webhook = read("../api/_src/whop/webhook.ts");
const core = read("../api/_src/whop/webhook-core.ts");
const page = read("../client/src/pages/PremiumPage.tsx");
const lib = read("../client/src/lib/whop.ts");
const balance = read("../api/_src/whop/balance-buy.ts");

test("P201 §1 — every verify branch returns the complete date payload (missing = null, never omitted)", () => {
  // the degraded branch (Whop API failure) must serve the stored dates
  const degraded = verify.split("Whop membership verification failed:")[1]?.split("degraded: true")[0] || "";
  assert.ok(degraded.includes("subscribedAt:") && degraded.includes("premiumSince:"), "degraded branch: subscribedAt + premiumSince present");
  assert.ok(degraded.includes("currentPeriodEnd: null"), "degraded branch: currentPeriodEnd explicitly null");
  // the no-valid-membership branch must serve the stored dates too
  const noMatch = verify.split("nmSub = await")[1]?.split("} catch (error)")[0] || "";
  // (slices end at stable markers: template ${uid} braces would truncate early)
  assert.ok(noMatch.includes("subscribedAt:") && noMatch.includes("premiumSince:"), "no-membership branch: subscribedAt + premiumSince present");
  // the healthy whop branch keeps returning everything
  const whopBranch = verify.split('source: "whop"')[0]?.split("res.status(200).json").slice(-1)[0] || "";
  assert.ok(whopBranch.includes("currentPeriodEnd: isoOrMsToMs(best.renewal_period_end)"), "whop branch: real renewal end, normalized");
  assert.ok(whopBranch.includes("subscribedAt,") && whopBranch.includes("premiumSince: since,"), "whop branch: both dates");
  // the not-configured branch already returned both — still pinned
  assert.ok(verify.includes('subscribedAt: typeof ncSub?.val?.() === "number"'), "not-configured branch: subscribedAt");
});

test("P201 §2+§5 — the REAL Whop subscribed_at seeds new records; historical dates are never overwritten", () => {
  assert.ok(verify.includes("resolveSubscribedAt(storedSub, (best as any).subscribed_at, nowMs)"), "verify seeds from best.subscribed_at");
  assert.ok(webhook.includes("whopSubMs") && webhook.includes("prevSub ?? whopSubMs ?? now"), "webhook seeds from m.subscribed_at, prev wins");
  // stored-value-first resolution: prev ?? whop ?? now (only new activations fall back to now)
  const helper = verify.split("function resolveSubscribedAt")[1]?.split("}")[0] || "";
  assert.ok(helper.includes("storedMs ?? isoOrMsToMs(whopSub) ?? nowMs"), "resolution order: stored → Whop → now");
  // the type now declares the field
  assert.ok(core.includes("subscribed_at?: string | null;"), "MembershipLike.subscribed_at declared");
  // balance-buy keeps its own semantics (new = now, renewing = preserved)
  assert.ok(balance.includes("subscribedAt: renewing ? (existingSubscribedAt ?? now) : now"), "balance purchases untouched");
});

test("P201 §3 — expiration mapping uses the real Whop renewal end, normalized to ms; no invented dates", () => {
  const norm = verify.split("function isoOrMsToMs")[1]?.split("\n}")[0] || "";
  assert.ok(norm.includes('Date.parse(v)'), "ISO strings parse to ms");
  assert.ok(norm.includes("v > 1e12 ? v : v * 1000"), "epoch seconds normalized to ms");
  assert.ok(norm.includes("return null"), "unparsable → null (never fabricated)");
  assert.ok(!verify.includes("Date.now() + 30"), "no arbitrary expiration math added");
  // webhook still copies the raw renewal fields into the record
  assert.ok(webhook.includes("renewalPeriodEnd: m.renewal_period_end ?? null"), "webhook persists the real renewal end");
});

test("P201 §4 — PremiumPage: missing dates show an honest unavailable state instead of hiding rows", () => {
  // each date row renders unconditionally (no {field && …} gating left)
  assert.ok(!page.includes("{premiumSince && ("), "member-since row is not hidden when the date is missing");
  assert.ok(!page.includes("{subscribedAt ? ("), "purchased row is not hidden when the date is missing");
  // P203 (owner) — the member-since row was REMOVED; the unavailable state
  // now covers purchased + time-remaining only
  assert.equal((page.match(/whopDateUnavailable/g) || []).length >= 2, true, "unavailable state used for purchased/remaining");
  assert.ok(page.includes("{msLeft != null ? ("), "countdown still live when a target exists");
  // parser contract unchanged: epoch-ms numbers AND ISO strings both normalize
  assert.ok(lib.includes('typeof d.currentPeriodEnd === "number" ? d.currentPeriodEnd'), "parser: ms numbers accepted");
  assert.ok(lib.includes("Date.parse(String(d.currentPeriodEnd))"), "parser: ISO strings accepted");
});

test("P201 §4b — the unavailable label exists in all four locales", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  assert.equal((lang.match(/whopDateUnavailable:/g) || []).length, 4, "whopDateUnavailable ×4 locales");
});

test("P201 §5 — data safety: no bulk writes, no date fabrication, revocation logic untouched", () => {
  assert.ok(!verify.includes(".set(") && !verify.includes("update({ subscribedAt: nowMs })"), "no blind overwrite writes in verify");
  assert.ok(verify.includes("await db.ref(`whopMemberships/${uid}`).update({"), "whopMemberships keeps the update() (partial) write shape");
  assert.ok(verify.includes("whop_auto_revoke") && verify.includes("owner_grant_expired"), "existing revocation/expiry paths unchanged");
  assert.ok(webhook.includes("whop_entitlement_deferred_to_balance"), "balance-purchase protection untouched");
});
