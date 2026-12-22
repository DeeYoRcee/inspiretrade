/**
 * P179 — COMMITTED API BUNDLE DRIFT GUARD.
 *
 * INCIDENT (owner forensic audit, 2026-12-13): the Partner "Create promo code"
 * button was dead in production. Root cause: `api/*.js` are COMMITTED esbuild
 * bundles of `api/_src/*` ("outputs are committed" — scripts/build-api.mjs),
 * and the P175 session edited the SOURCES without re-running `npm run
 * build:api` / committing the outputs. The deployed `/api/referral` function
 * predated the promo phase: `promo-check` answered MISSING_TOKEN (the action
 * fell through to requireUser) and `partner-promo-set` did not exist, while
 * the CLIENT bundle DID carry the editor — so the availability check 401'd,
 * the editor swallowed it and the Create button stayed disabled forever. The
 * rebuild also surfaced stale code in 7 OTHER functions (admin, alerts-cron,
 * cases, fragments/combine, rewards/claim, wallet, whop — 891 missing lines).
 *
 * This suite pins the newest action/marker of every phase that touched the API
 * into the COMMITTED bundle text, so a forgotten rebuild can never deploy a
 * stale function again. Add an entry whenever a phase introduces a new
 * endpoint/action/error code.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const MARKERS: [file: string, marker: string, why: string][] = [
  // P175 — partner promo codes (THE incident)
  ["api/referral.js", "promo-check", "P175 public availability check is routed before requireUser"],
  ["api/referral.js", "partner-promo-set", "P175 atomic custom-code claim"],
  ["api/referral.js", "CODE_TAKEN", "P175 duplicate rejection"],
  ["api/referral.js", "promoRegistrations", "P175 promo registration counter"],
  // P120/P101.1 — referral core invariants
  ["api/referral.js", "SELF_REFERRAL", "self-referral block"],
  ["api/referral.js", "REFERRAL_EXPIRED", "30-day attribution window"],
  // P136 — P2P credit-card deposit rails
  ["api/wallet.js", "p2p-config", "P136 P2P card config endpoint"],
  ["api/wallet.js", "p2p-upload", "P136 private receipt upload"],
  // P102/P172 — level rewards + prop schedule
  ["api/rewards/claim.js", "freeProp30", "level-30 $10,000 free-prop grant marker"],
  ["api/rewards/claim.js", "prop25000", "P172 $25,000 auto-grant tier"],
  // P66+ admin surface
  ["api/admin.js", "chat-send", "admin support-chat reply action"],
  ["api/admin.js", "set-username", "admin username action"],
  // cases / whop / fragments
  ["api/cases/open.js", "DUPLICATE", "case-open duplicate guard"],
  ["api/whop.js", "checkout", "whop checkout action"],
  ["api/fragments/combine.js", "combine", "fragment combiner bundle present"],
  // P179 fixes — settlement hardening + exec gate + constant-time cron secret
  ["api/admin.js", "SETTLEMENT_RETRY", "partner withdrawal settlement resume path"],
  ["api/admin.js", "payoutCredits", "trader payout credit stamp (resume-safe)"],
  ["api/trading.js", "safeSecretCompare", "constant-time cron secret comparison"],
  ["api/alerts-cron.js", "safeSecretCompare", "constant-time cron secret comparison (daily floor)"],
];

for (const [file, marker, why] of MARKERS) {
  test(`drift guard: ${file} contains "${marker}" (${why})`, () => {
    const text = read(file);
    assert.ok(
      text.includes(marker),
      `STALE API BUNDLE: ${file} does not contain "${marker}" — run "npm run build:api" and commit the outputs before deploying`,
    );
  });
}
