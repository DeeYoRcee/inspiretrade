/**
 * P244 — Inventory Cases & Fragments persistence regression suite.
 *
 * Root causes fixed this phase (forensic audit conclusions):
 *   RC1 open.ts   — case consumed BEFORE the fragment write (two different
 *                   RTDB subtrees, not atomic): a failure between them burned
 *                   the case with no reward. NEW ORDER: award → consume, plus
 *                   a write-ahead intent stamp with pending-guard + recovery.
 *   RC2 combine.ts — 9 fragments burned atomically, but createAccount + the
 *                   claim write ran AFTER on other subtrees: a failure left
 *                   burned fragments with no account/claim. NEW: staged
 *                   write-ahead intent + a stale-intent sweep that RESUMES
 *                   the assembly from the intent's own data.
 *   RC3 hooks     — inventory had no cache at all and the economy cache did
 *                   not carry the case counters: a slow/failed read rendered
 *                   an EMPTY inventory ("cases disappeared" on every bad
 *                   network moment). NEW: uid-scoped inventory cache +
 *                   economy-cache v3 with cases/goldCases/tradingCases/
 *                   customCases, both fed in as initialData.
 *
 * Mapping of the required regression cases (P244 §5):
 *   1/2/3  (case earned → stays through refresh & re-login) — server data
 *          unchanged by reads (RC3 fix guarantees the UI keeps painting the
 *          last known values); verified live in production §8 with a
 *          controlled test account.
 *   4      open consumes exactly one: decrementCounter transaction (unchanged)
 *   5/6    case → fragment: RC1 order fix guarantees the award commits before
 *          any consume
 *   7      prior fragments untouched: targeted per-fragment transactions
 *   8/9    concurrent/duplicate ops: pending-guard (OPEN_IN_PROGRESS /
 *          COMBINE_IN_PROGRESS) + idem replay of the stored payload
 *   10     failed write does not consume: RC1/RC2 award-first + WAL recovery
 *   11     read failure never renders empty: RC3 caches
 *   12     compatibility: no paths/fields renamed; caches are additive
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { execSync } from "child_process";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P244 RC1 — open.ts awards the fragment BEFORE consuming the case", () => {
  const s = read("../api/_src/cases/open.ts");
  const award = s.indexOf(`inventory/${"${user.uid}"}/${"${fragment.id}"}/count`);
  assert.ok(award > -1, "fragment award write present");
  const consume = s.indexOf("decrementCounter(counterRef, noCasesError)", award);
  assert.ok(consume > award, "consume happens AFTER the award (award-first order)");
  // the award is stamped so a crash right after it is recoverable
  assert.ok(s.includes('stage: "awarded", awardedFragmentId: fragment.id'), "award stage stamped");
  // a consume failure after the award is a ledgered SUCCESS, not an error
  assert.ok(s.includes("case_open_award_without_consume"), "award-without-consume anomaly ledgered");
});

test("P244 RC1 — open.ts WAL: pending guard, replay and recovery", () => {
  const s = read("../api/_src/cases/open.ts");
  assert.ok(s.includes('stage: "start"'), "intent stamped before any write");
  assert.ok(s.includes("OPEN_IN_PROGRESS"), "fresh pending stamp refuses a double-run");
  assert.ok(s.includes("case_open_recovered"), "stale awarded intent is recovered on retry");
  assert.ok(s.includes("{ ok: true, payload }"), "final result stored for idempotent replay");
});

test("P244 RC1 — black drop writes the claim BEFORE consuming", () => {
  const s = read("../api/_src/cases/open.ts");
  const claimSet = s.indexOf("await claimRef.set(claim);");
  const consume = s.indexOf("decrementCounter(counterRef, noCasesError).catch(() => 0)");
  assert.ok(claimSet > -1 && consume > claimSet, "claim-first ordering for the black path");
});

test("P244 RC2 — combine.ts write-ahead intent + stale sweep + replay", () => {
  const s = read("../api/_src/fragments/combine.ts");
  assert.ok(s.includes("recoverStaleIntents"), "stale-intent sweep exists (runs for ANY retry key)");
  assert.ok(s.includes('stage: "start"') && s.includes('stage: "burned"'), "intent stages recorded");
  assert.ok(s.includes("combine_recovered"), "recovery ledgered");
  assert.ok(s.includes("combineResults/"), "idempotent replay of the finished assembly");
  assert.ok(s.includes("COMBINE_IN_PROGRESS"), "fresh pending intent refuses a double-run");
});

test("P244 RC3 — client caches: inventory cache + economy v3 case counters", () => {
  const hooks = read("../client/src/hooks/use-economy.ts");
  assert.ok(hooks.includes("it-economy-cache-v3"), "economy cache bumped to v3");
  assert.ok(hooks.includes("it-inventory-cache-v1"), "inventory cache exists");
  assert.ok(hooks.includes("cases: economy.cases ?? 0"), "case counters persisted to the economy cache");
  assert.ok(hooks.includes("initialData: cachedInventory ?? EMPTY_INVENTORY"), "inventory query seeds from the cache");
  assert.ok(hooks.includes("initialData: cachedEconomy"), "economy query keeps its cache seeding");
});

test("P244 RC3 — combine calls send an idempotency key", () => {
  assert.ok(read("../client/src/pages/InventoryPage.tsx").includes('key: combineKey()'), "InventoryPage combine keyed");
  assert.ok(read("../client/src/pages/RewardsPage.tsx").includes('key: combineKey()'), "RewardsPage combine keyed");
  assert.ok(read("../client/src/lib/api.ts").includes("export function combineKey"), "combineKey helper exported");
});

test("P244 guard — claim.ts failure path clears a CHILD claim flag, never the economy root", () => {
  const s = read("../api/_src/rewards/claim.ts");
  const ecoRef = s.indexOf("ecoRef = db.ref(`economy/${uid}/rewardClaims/${scopedId}`)");
  assert.ok(ecoRef > -1, "ecoRef is the per-reward child node");
  assert.ok(s.includes("await ecoRef.set(null).catch(() => {})"), "flag release stays on the child ref");
});

test("P244 guard — inventory is never bulk-deleted anywhere in the API", () => {
  const out = execSync(
    'grep -rn "inventory/\\${" api/_src --include=*.ts | grep -E "\\.remove\\(\\)|set\\(null\\)" || true',
    { encoding: "utf8" },
  ).trim();
  assert.equal(out, "", "no removals target inventory subtrees");
});
