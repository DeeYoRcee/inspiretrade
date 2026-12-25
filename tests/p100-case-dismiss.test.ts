/**
 * P100 — Daily Reward case result dismissal ("Nice!" / "Not now" / X).
 * Owner report: clicking Nice/Not now showed "Something broke" + Reload app
 * while the reward itself was saved. Root cause: the RESULT stage rendered
 * <FragmentCard fragmentId={activeFragment!.id}> — during the Radix close
 * animation the parent has ALREADY nulled caseResult/blackResult, so
 * activeFragment was null and `.id` threw a render TypeError caught by the
 * AppErrorBoundary. Every dismissal path (X included) rides that render.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P100 result stage never reads .id off a possibly-null fragment", () => {
  const s = read("../client/src/components/rewards/CaseOpeningDialog.tsx");
  assert.ok(!s.includes("activeFragment!.id"), "the non-null assertion is gone");
  assert.ok(s.includes(": activeFragment ? (") && s.includes(") : null}"),
    "the fragment card renders only when a fragment actually exists");
});

test("P100 X, Nice! and Not now share one idempotent dismissal handler", () => {
  const s = read("../client/src/components/rewards/CaseOpeningDialog.tsx");
  assert.ok(s.includes("const dismissResult = () => {"), "shared handler exists");
  assert.ok(s.includes("caseSpinStop();\n    onClose();"), "handler stops the show audio then closes");
  // every dismissal site routes through it — no direct onClose clicks remain
  const btnCloses = [...s.matchAll(/onClick=\{(onClose|dismissResult)\}/g)].map((m) => m[1]);
  assert.ok(btnCloses.length >= 2, "result buttons found");
  assert.ok(btnCloses.every((h) => h === "dismissResult"), "buttons use the shared handler, not raw onClose");
  assert.ok(s.match(/onOpenChange=\{\(next\) => \{ if \(!next\) dismissResult\(\); \}\}/), "X/backdrop/Escape use it too");
});

test("P100 dismissal cannot re-claim, re-roll or delete the reward", () => {
  const daily = read("../client/src/components/rewards/DailyRewardDialog.tsx");
  const onClose = daily.slice(daily.indexOf("<CaseOpeningDialog"));
  assert.ok(onClose.includes("setCaseResult(null)"), "close only nulls presentation state");
  assert.ok(onClose.includes("invalidate()"), "reward queries refresh (economy/inventory/claims)");
  assert.ok(!onClose.includes("claimMutation.mutate"), "dismissal never re-claims");
  assert.ok(!onClose.includes("openMutation.mutate"), "dismissal never re-opens/rerolls a case");
  assert.ok(!onClose.includes("sessionStorage.removeItem"), "dismissal never resets the claim state");
  // persistence: inventory/economy invalidations keep the credited fragment visible
  const inv = read("../client/src/hooks/use-economy.ts");
  assert.ok(inv.includes('queryKey: ["inventory"]'), "inventory is among the refreshed families");
});
