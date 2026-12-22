/**
 * P218 — structural guard for the deployable RTDB rules.
 *
 * The REAL behavioral verification runs in the Firebase emulator
 * (scripts/p218_emulator_test.mjs — 21/21 PASS, see the P218 report).
 * This test pins the ARTIFACT so a regression cannot ship silently:
 *  · users/$uid no longer carries the blanket `.write: "$uid === auth.uid"`;
 *  · the write grant REQUIRES all five privileged profile fields to be
 *    UNCHANGED (create, update AND delete — .validate cannot stop deletes);
 *  · the P214 .validate layer stays as defense-in-depth;
 *  · server-only nodes stay server-only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const rules = JSON.parse(readFileSync(new URL("../database.rules.json", import.meta.url), "utf8"));

test("P218 §2 — users/$uid blanket write is GONE", () => {
  const w = rules.rules.users.$uid[".write"] || "";
  assert.ok(!w.includes('"$uid === auth.uid"'), "the old blanket grant must not return");
  assert.ok(!["$uid === auth.uid"].includes(w), "users/$uid is no longer self-write-all");
});

test("P218 §2 — the write grant requires ALL 5 privileged fields unchanged", () => {
  const w = String(rules.rules.users.$uid[".write"]);
  assert.ok(w.includes("auth.uid === $uid"), "still scoped to the owner");
  for (const f of ["ceo", "vip", "premiumUntil", "usernameCap", "premiumInterval"]) {
    assert.ok(w.includes(`newData.child('profile/${f}').val() === data.child('profile/${f}').val()`),
      `profile/${f} must be unchanged-locked (create/update/delete)`);
  }
  assert.ok(w.includes("auth !== null"), "authenticated only");
});

test("P218 §2 — P214 validate layer stays (defense in depth)", () => {
  const profile = rules.rules.users.$uid.profile;
  for (const f of ["ceo", "vip", "premiumUntil", "usernameCap", "premiumInterval"]) {
    assert.equal(profile[f]?.[".validate"], "newData.val() === data.val()");
  }
});

test("P218 §5 — untouched surfaces stay exactly as they were", () => {
  for (const node of ["whopMemberships", "economy", "frames", "admins", "payments", "orders"]) {
    assert.equal(rules.rules[node].$uid[".write"], false, `${node} stays server-only`);
  }
  for (const node of ["terminalSettings", "musicPrefs", "terminalAlerts", "notifications", "chartWorkspaces", "terminalDrawings", "chart", "replaySessions", "backtests", "userPrefs"]) {
    assert.equal(rules.rules[node].$uid[".write"], "$uid === auth.uid", `${node} keeps its client write`);
  }
});
