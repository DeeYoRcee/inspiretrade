/**
 * P214 — VIP ENTITLEMENT SECURITY (owner audit regression).
 *
 * The audit's CRITICAL finding: `users/$uid/profile` is client-writable
 * (".write": "$uid === auth.uid") and the fields `ceo`, `vip`, `premiumUntil`,
 * `usernameCap`, `premiumInterval` had NO .validate — a signed-in user could
 * write their own `profile.ceo = true` and `api/_src/lib/vip.ts isVipActive`
 * grants full Premium to ceo===true, timelessly. The fix: strict-equality
 * validators (a client can never CREATE, CHANGE or DELETE these values; the
 * Admin SDK used by every server writer bypasses rules entirely).
 *
 * Structural test: parses database.rules.json and asserts the exact
 * validators + the surrounding server-only surfaces.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const rules = JSON.parse(readFileSync(new URL("../database.rules.json", import.meta.url), "utf8"));
const profile = rules.rules.users.$uid.profile;

const STRICT = "newData.val() === data.val()";

test("P214 rules: the 5 previously unguarded VIP fields are client-immutable", () => {
  for (const field of ["ceo", "vip", "premiumUntil", "usernameCap", "premiumInterval"]) {
    assert.equal(profile[field]?.[".validate"], STRICT,
      `expected: users/$uid/profile/${field} accepts only unchanged values from clients`);
  }
});
test("P214 rules: pre-existing protections still stand", () => {
  // isPremium can never flip false→true from the client (P98-era rule)
  assert.equal(profile.isPremium[".validate"],
    "newData.isBoolean() && (newData.val() === false || newData.val() === data.val())");
  for (const field of ["premiumPlan", "premiumSince", "premiumSource", "whopMembershipId"]) {
    assert.ok(profile[field]?.[".validate"]?.includes("newData.val() === data.val()"),
      `expected: ${field} stays client-immutable`);
  }
  // the sensitive stores stay server-only
  for (const node of ["whopMemberships", "economy", "frames", "admins", "payments", "orders"]) {
    assert.equal(rules.rules[node].$uid[".write"], false, `expected: ${node} is server-only`);
  }
});
test("P214 server: the entitlement predicate still enforces premiumUntil per request", () => {
  const vip = readFileSync(new URL("../api/_src/lib/vip.ts", import.meta.url), "utf8");
  assert.ok(vip.includes("until > Date.now()"), "expected: expiry compared against server time");
  assert.ok(vip.includes("premiumUntil"), "expected: premiumUntil drives the predicate");
  // every server writer uses the Admin SDK (rules bypass) — the strict
  // validators can never block legitimate grants
  for (const f of ["api/_src/admin/grant-vip.ts", "api/_src/whop/balance-buy.ts", "api/_src/whop/webhook.ts"]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(/lib\/firebase|rtdb\(|getDatabase|firestore\(|firebase-admin|firebaseAdmin/.test(src),
      `expected: ${f} writes through the Admin SDK`);
  }
});
test("P214 server: owner grants carry a real premiumUntil (manual expiry)", () => {
  const grant = readFileSync(new URL("../api/_src/admin/grant-vip.ts", import.meta.url), "utf8");
  assert.ok(grant.includes("PLAN_DAYS"), "expected: fixed-day plan durations");
  assert.ok(grant.includes("premiumUntil"), "expected: owner grants set premiumUntil");
});
