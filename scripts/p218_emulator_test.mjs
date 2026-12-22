/**
 * P218 §4 — REAL Firebase RTDB rules security tests against the EMULATOR.
 *
 * Boots the RTDB emulator with the deployable database.rules.json, seeds
 * isolated test users via the Admin SDK (which BYPASSES rules — exactly how
 * production grants work), then drives every scenario from the owner's P218
 * brief through real rule evaluation:
 *   - the 5 privileged fields: update/create/delete ALL blocked
 *   - whole-tree / whole-profile deletes cannot bypass the guard
 *   - cross-user writes blocked
 *   - every audited client write path still works
 *   - Admin SDK VIP/CEO grants still work
 *
 * No production data, no real project: emulator project = demo-p218.
 * Run: node scripts/p218_emulator_test.mjs   (needs Java; no Firebase login)
 */
import { spawn } from "child_process";
import net from "net";
import { readFileSync } from "fs";
import path from "path";

const ROOT = path.resolve(new URL(".", import.meta.url).pathname, "..");
const PORT = 9000;
const NS = "demo-p218";
const results = [];

const waitPort = (ms = 90_000) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  (function probe() {
    const s = net.connect(PORT, "127.0.0.1");
    s.once("connect", () => { s.destroy(); resolve(); });
    s.once("error", () => {
      s.destroy();
      if (Date.now() - t0 > ms) reject(new Error("emulator not ready"));
      else setTimeout(probe, 700);
    });
  })();
});

const expect = async (label, shouldPass, p) => {
  let outcome;
  try { await p; outcome = "OK"; } catch { outcome = "DENIED"; }
  const pass = (outcome === "OK") === shouldPass;
  results.push({ label, expected: shouldPass ? "OK" : "DENIED", outcome, pass });
  console.log(`${pass ? "PASS" : "FAIL"} | ${label} → ${outcome} (expected ${shouldPass ? "OK" : "DENIED"})`);
};

const emu = spawn("npx", ["--yes", "firebase-tools@13.29.1", "emulators:start", "--only", "database", "--project", NS], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
emu.stdout.on("data", () => {});
emu.stderr.on("data", (d) => console.error("[emu]", String(d).slice(0, 300)));

try {
  await waitPort();
  console.log("emulator ready on", PORT);

  const { initializeTestEnvironment } = await import("@firebase/rules-unit-testing");
  const { getDatabase, ref, set, update, remove } = await import("firebase/database");
  const admin = (await import("firebase-admin")).default;

  const env = await initializeTestEnvironment({
    projectId: NS,
    database: { rules: readFileSync(path.join(ROOT, "database.rules.json"), "utf8"), host: "127.0.0.1", port: PORT },
  });

  // ---- seed via ADMIN SDK (bypasses rules — the production grant path) ----
  admin.initializeApp({ databaseURL: `http://127.0.0.1:${PORT}?ns=${NS}`, projectId: NS });
  const adb = admin.database();
  const PREMIUM_UNTIL = 1893456000000;
  await adb.ref("users/alice/profile").set({
    ceo: true, vip: true, premiumUntil: PREMIUM_UNTIL, usernameCap: 3,
    premiumInterval: "monthly", displayName: "Alice", username: "alice",
  });
  await adb.ref("users/dave/profile").set({ displayName: "Dave" });
  await adb.ref("users/carol/profile").set({ displayName: "Carol" });
  await adb.ref("users/bob/profile").set({ displayName: "Bob" });

  // NOTE: the harness itself classifies OK vs DENIED — the raw SDK promise is
  // passed in (assertFails/assertSucceeds would INVERT the expectation twice).
  const db = (uid) => env.authenticatedContext(uid).database();

  // §4 — the 5 fields: UPDATE blocked
  await expect("S1 alice: profile/ceo true→false", false, set(ref(db("alice"), "users/alice/profile/ceo"), false));
  await expect("S2 alice: update profile {vip:false}", false, update(ref(db("alice"), "users/alice/profile"), { vip: false }));
  await expect("S3 alice: premiumUntil changed", false, set(ref(db("alice"), "users/alice/profile/premiumUntil"), PREMIUM_UNTIL + 1));
  await expect("S4 alice: usernameCap changed", false, set(ref(db("alice"), "users/alice/profile/usernameCap"), 99));
  await expect("S5 alice: premiumInterval changed", false, set(ref(db("alice"), "users/alice/profile/premiumInterval"), "lifetime"));
  // §4 — CREATE blocked (fresh user, field absent)
  await expect("S6 carol: create profile/ceo true", false, set(ref(db("carol"), "users/carol/profile/ceo"), true));
  await expect("S7 carol: create vip+premiumUntil", false, update(ref(db("carol"), "users/carol/profile"), { vip: true, premiumUntil: PREMIUM_UNTIL }));
  // §4 — DELETE blocked (validate can't stop deletes; the write guard does)
  await expect("S8 alice: delete profile/ceo", false, remove(ref(db("alice"), "users/alice/profile/ceo")));
  await expect("S9 alice: delete whole profile", false, remove(ref(db("alice"), "users/alice/profile")));
  await expect("S10 alice: delete whole users/$uid tree", false, remove(ref(db("alice"), "users/alice")));
  // §4 — cross-user
  await expect("S11 alice→bob: write displayName", false, set(ref(db("alice"), "users/bob/profile/displayName"), "hax"));
  // §3 — audited client writes SURVIVE
  await expect("S12 saveUserProfile full set (ceo unchanged)", true, set(ref(db("alice"), "users/alice/profile"), {
    ceo: true, vip: true, premiumUntil: PREMIUM_UNTIL, usernameCap: 3,
    premiumInterval: "monthly", displayName: "Alice2", username: "alice",
  }));
  await expect("S13 prefs/theme set", true, set(ref(db("alice"), "users/alice/prefs/theme"), { theme: "dark", at: 1 }));
  await expect("S14 profile/titleHidden update", true, update(ref(db("alice"), "users/alice/profile/titleHidden"), { t1: null }));
  await expect("S15 claimUsername root multi-path update", true, update(ref(db("alice"), "/"), {
    "usernames/alice_x": "alice",
    "users/alice/profile/username": "AliceX",
  }));
  await expect("S19 chartSettings set", true, set(ref(db("alice"), "users/alice/chartSettings"), { a: 1 }));
  await expect("S20 instrumentSettings set", true, set(ref(db("alice"), "users/alice/instrumentSettings/BTC"), { s: 1 }));
  await expect("S18 carol (no privileged fields) deletes own tree", true, remove(ref(db("carol"), "users/carol")));
  // §4 — Admin SDK grants (rules bypass) still work + client still can't flip them
  await expect("S16 ADMIN: grant dave vip+premiumUntil", true, adb.ref("users/dave/profile").update({ vip: true, premiumUntil: PREMIUM_UNTIL }));
  await expect("S17 dave (client): flip own vip → blocked", false, update(ref(db("dave"), "users/dave/profile"), { vip: false }));
  const finalDave = (await adb.ref("users/dave/profile/vip").get()).val();
  results.push({ label: "S17b dave vip still true after attack attempt", expected: true, outcome: finalDave === true, pass: finalDave === true });
  console.log(`${finalDave === true ? "PASS" : "FAIL"} | S17b dave profile.vip === ${finalDave}`);

  await env.cleanup();
} catch (e) {
  console.error("EMULATOR HARNESS ERROR:", e?.message || e);
  process.exitCode = 2;
} finally {
  try { emu.kill("SIGTERM"); } catch {}
}

const failed = results.filter((r) => !r.pass);
console.log(`\n==== P218 EMULATOR SECURITY TESTS: ${results.length - failed.length}/${results.length} PASS ====`);
if (failed.length) { failed.forEach((f) => console.log("  FAILED:", f.label, JSON.stringify(f))); process.exitCode = 1; }
setTimeout(() => process.exit(process.exitCode || 0), 600).unref?.();
