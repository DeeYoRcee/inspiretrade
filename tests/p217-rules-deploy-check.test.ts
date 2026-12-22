/**
 * P217 — Firebase RTDB rules deployment pre-flight (structural).
 *
 * The P214 privilege-escalation fix (strict-equality validators on
 * users/$uid/profile: ceo, vip, premiumUntil, usernameCap, premiumInterval)
 * is committed but can only go LIVE via
 *   firebase deploy --only database --project inspiretradez-7f020
 * The sandbox has no Firebase credentials (the CLI answered
 * "Failed to authenticate, have you run firebase login?"), so this test pins
 * the DEPLOYABLE state: config targets the right project, the rules file is
 * the one firebase.json ships, and the five validators are present in the
 * exact deployable artifact.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const rules = JSON.parse(readFileSync(new URL("../database.rules.json", import.meta.url), "utf8"));
const fjson = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8"));
const rc = JSON.parse(readFileSync(new URL("../.firebaserc", import.meta.url), "utf8"));

test("P217 config — firebase.json ships database.rules.json for project inspiretradez-7f020", () => {
  assert.equal(fjson.database?.rules, "database.rules.json");
  assert.equal(rc.projects.default, "inspiretradez-7f020");
});

test("P217 rules — the five P214 client-immutable validators are in the deployable file", () => {
  const profile = rules.rules.users.$uid.profile;
  for (const field of ["ceo", "vip", "premiumUntil", "usernameCap", "premiumInterval"]) {
    assert.equal(profile[field]?.[".validate"], "newData.val() === data.val()",
      `${field} must stay client-immutable in the DEPLOYED rules`);
  }
  // the surrounding server-only surfaces still hold
  for (const node of ["whopMemberships", "economy", "frames", "admins", "payments", "orders"]) {
    assert.equal(rules.rules[node].$uid[".write"], false, `${node} stays server-only`);
  }
});
