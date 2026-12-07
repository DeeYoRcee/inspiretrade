/**
 * P112.4 — payout CERTIFICATE HISTORY + partner-admin hardening
 *
 * §1  Certificates history: a user-scoped server surface derives the same
 *     payoutCertRecord records across ALL of the user's accounts (own-subtree
 *     only), a /api/trading?action=certificates route serves it, the client
 *     API has payoutCertificates(), and the PayoutPanel (the "certificates"
 *     section inside the Prop Accounts area) renders the history list with a
 *     pfCertHistory label localized in all four languages.
 * §2  Partner-admin hardening (owner reported approve AND reject both failing):
 *     every RTDB read/transaction on the POST path is wrapped so the REAL
 *     error reaches the owner toast (no more bare "Unexpected server error"),
 *     each attempt is ledgered before any work, approve works from every
 *     state except already-approved (suspended → approved allowed), and
 *     reject works from EVERY state (suspended included).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P112.4 §1 — payout certificate history: server + route + client + UI + i18n", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("export async function payoutCertificatesRead(uid: string)"), "user-scoped certificate history read exists");
  assert.ok(store.includes("payoutCertRecord(p, name, kl,"), "history derives the SAME certificate records");
  assert.ok(store.includes('p.status !== "approved" && p.status !== "paid"'), "only approved/paid payouts mint certificates");
  assert.ok(store.includes("accountName: name"), "each row carries the account name");
  assert.ok(store.includes("out.sort((a, b) => b.createdAt - a.createdAt)"), "history is newest-first");

  const route = read("../api/_src/trading/index.ts");
  assert.ok(route.includes("async certificates(req, res, user)"), "GET ?action=certificates route exists");
  assert.ok(route.includes("store.payoutCertificatesRead(user.uid)"), "route serves the own-subtree read");
  assert.ok(route.includes('"certificates", // P112.4'), "certificates is GET-allowlisted (the trading fn 405s non-listed GETs)");

  const api = read("../client/src/lib/trading-api.ts");
  assert.ok(api.includes('payoutCertificates: () =>'), "client API method exists");
  assert.ok(api.includes('"/api/trading?action=certificates"'), "client hits the certificates action");

  const ui = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(ui.includes('queryKey: ["pf-certs"]'), "PayoutPanel loads the user-wide certificate history");
  assert.ok(ui.includes("pfCertHistory"), "history block is labeled");
  assert.ok(ui.includes("/certificate/payout/${c.pid}?aid=${encodeURIComponent(c.aid)}"), "rows link to the payout certificate page");

  const lc = read("../client/src/lib/language-context.tsx");
  for (const label of ['pfCertHistory: "Certificates history"', 'pfCertHistory: "История сертификатов"', 'pfCertHistory: "Sertifikatlar tarixi"', 'pfCertHistory: "سجل الشهادات"']) {
    assert.ok(lc.includes(label), `localized label present: ${label}`);
  }
});

test("P112.4 §2 — partner admin: real errors surface, every-state transitions", () => {
  const p = read("../api/_src/admin/partners.ts");
  assert.ok(p.includes("partner_action_attempt"), "every POST attempt is ledgered before any RTDB work");
  assert.ok(p.includes("PARTNER_TX_FAILED") && p.includes("PARTNER_READ_FAILED"), "RTDB failures carry the REAL message to the owner toast");
  // P114 — the guarded transaction helper moved into the db-injected core
  assert.ok(p.includes("txRun(db, `partners/${uid}`, approveTx)") && p.includes("txRun(db, `partners/${uid}`, rejectTx)"), "approve + reject run through the guarded transaction helper");
  // approve: suspended → approved allowed (only already-approved is a no-op)
  const approve = p.slice(p.indexOf("export async function approvePartner"), p.indexOf("/** P114 — reject core"));
  assert.ok(approve.includes('if (cur?.status === "approved") return cur;'), "approve no-ops only on already-approved (P119 optional-chaining form)");
  assert.ok(!approve.includes('cur.status === "suspended"'), "approve no longer blocks on suspended");
  // reject: works from EVERY state — no state-based no-op at all
  const reject = p.slice(p.indexOf("export async function rejectPartner"), p.indexOf("export default handle"));
  assert.ok(!reject.includes('cur.status === "suspended"'), "reject no longer blocks on suspended");
  assert.ok(reject.includes("status: \"rejected\""), "reject always transitions to rejected");
});
