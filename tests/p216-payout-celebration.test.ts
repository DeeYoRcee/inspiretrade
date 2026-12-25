/**
 * P216 — PROP PAYOUT APPROVAL CELEBRATION & CERTIFICATE (owner audit).
 *
 * The server settlement chain (P96/P179) is UNTOUCHED — these tests pin the
 * safety invariants the celebration depends on, plus the client experience
 * fixes shipped for the owner's P216 brief:
 *  · the approval modal now actually FIRES (the admin writes category
 *    "wallet"; the old filter accepted only "payout" — dead UI in production);
 *  · the modal copy matches the owner's brief verbatim;
 *  · the payout certificate carries Prop account type + Account size + the
 *    approval date (paidAt) and reads INSPIRETRADE PAYOUT CERTIFICATE;
 *  · the certificate signature reads "CEO & Founder" only;
 *  · the 41-49 per-level background gifts are reverted (owner request).
 *
 * Server behavior is verified STRUCTURALLY (source-scan of the actual
 * settlement code — the repo's established offline test pattern); the pure
 * transition matrix is verified directly. No real payout, balance or user
 * data is touched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { canTransition, transitionPayout, payoutCertRecord } from "../shared/prop-payout-core.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const settlements = read("../api/_src/admin/payouts.ts");
const modal = read("../client/src/components/wallet/PayoutApprovedModal.tsx");
const certPage = read("../client/src/pages/PayoutCertificatePage.tsx");
const certTemplate = read("../client/src/components/certificate/CertificateTemplate.tsx");
const certExport = read("../client/src/components/certificate/CertificateExport.tsx");

// ---- 1-2. successful approval → wallet credit, exactly once -----------------
test("P216 §1-2 — approve credits the site balance atomically with the payout stamp", () => {
  assert.ok(settlements.includes(`action === "approve" ? "paid" : "rejected"`), "approve transitions the payout to PAID inside the Firestore transaction");
  assert.ok(settlements.includes("e.payoutCredits?.[payoutId]"), "the payoutCredits stamp is checked INSIDE the economy transaction");
  assert.ok(settlements.includes("e.coins = Math.round(((Number(e.coins) || 0) + amountUsd) * 100) / 100"), "the credited amount lands on economy.coins (the InspireTrade wallet)");
  assert.ok(settlements.includes('"payout_paid_credited"'), "the audit ledger row is written");
});

// ---- 3. notification exactly once -------------------------------------------
test("P216 §3 — the celebration fires exactly once per approval, server-acked", () => {
  assert.ok(modal.includes("certSeenAt == null"), "only notifications WITHOUT the seen marker are eligible");
  assert.ok(modal.includes("certSeenAt: Date.now(), readAt: Date.now()"), "dismiss marks certSeenAt + readAt on the RTDB notification (server truth)");
  assert.ok(modal.includes(`n.category === "wallet" || n.category === "payout"`), "P216 FIX — the filter accepts the wallet category the admin actually writes");
  assert.ok(modal.includes(`String(n.title || "").startsWith("Payout approved")`), "only approval rows (never rejections) trigger the celebration");
});

// ---- 4-5. certificate from server data ---------------------------------------
test("P216 §4-5 — certificate is derived from server data, never client input", () => {
  assert.ok(settlements.includes("payoutCertRecord(next, name, kindL, Number(payout.snapshot?.startingBalance) || 0)"), "the certificate record is built from the SETTLED payout + the account snapshot");
  assert.ok(settlements.includes('fdb.collection("payoutCertificates").doc(uid).collection("certs").doc(payoutId)'), "the record is stored under the trader's certificate subtree");
  assert.ok(settlements.includes(`if (action === "approve") {`), "the certificate is issued in the approve branch ONLY");
  assert.ok(certPage.includes("propApi.payoutSummary") || certPage.includes("tradingApi.getAccounts"), "the certificate page reads the server read-model, not client state");
  assert.ok(certPage.includes("Number(cert.amountUsd).toFixed(2)"), "the amount renders from the server record");
});

// ---- 6-7. duplicate approve / duplicate delivery -----------------------------
test("P216 §6-7 — duplicates can never double-credit", () => {
  assert.equal(canTransition("paid", "paid"), false, "the reducer forbids paid → paid");
  assert.equal(canTransition("paid", "approved"), false, "paid is terminal");
  assert.ok(settlements.includes(`if (payout.status === to) throw new HttpError(409, "ALREADY_PROCESSED"`), "a replayed approve hits 409 ALREADY_PROCESSED");
  assert.ok(settlements.includes("if (stamped) throw e;"), "the resume path refuses to credit when the stamp already exists");
});

// ---- 8. rejected payout -------------------------------------------------------
test("P216 §8 — a rejected payout produces NO celebration and NO certificate", () => {
  assert.equal(canTransition("pending", "rejected"), true);
  assert.equal(canTransition("rejected", "paid"), false, "a rejected request can never be paid afterwards");
  assert.ok(modal.includes('startsWith("Payout approved")'), "rejected notifications never match the celebration title");
  const approveBranch = settlements.slice(settlements.indexOf('if (action === "approve") {'));
  assert.ok(approveBranch.includes("payoutCertRecord"), "certificate issuance sits inside the approve branch");
});

// ---- 9. offline user → next login --------------------------------------------
test("P216 §9 — offline traders get the celebration on the next visit", () => {
  assert.ok(modal.includes("subscribeNotificationCenter"), "the modal rides the synced notification stream (RTDB persists offline approvals)");
  assert.ok(modal.includes("source === \"synced\""), "the celebration reacts to SERVER-synced notifications, not local echo");
});

// ---- 10. certificate access authorization ------------------------------------
test("P216 §10 — certificates are read from the trader's own subtree only", () => {
  const trading = read("../api/_src/trading/index.ts");
  assert.ok(trading.includes("store.payoutCertificatesRead(user.uid)"), "the certificates action is scoped to the CALLER's uid");
  assert.ok(certPage.includes("tradingApi.getAccounts()"), "the deep-link lookup scans only the trader's OWN accounts");
});

// ---- 11. PDF failure ≠ payout failure ----------------------------------------
test("P216 §11 — a certificate/email failure can never roll back the settlement", () => {
  assert.ok(settlements.includes(".catch(() => {})"), "the certificate + email writes are fire-and-forget");
  assert.ok(settlements.indexOf("creditPayoutOnce") < settlements.indexOf("catch { /* email is best-effort"), "the credit completes BEFORE the best-effort notification block");
  assert.ok(certPage.includes("Print / PDF"), "a failed capture keeps the Print/PDF fallback reachable");
});

// ---- 12. existing payout regression (pure matrix) ----------------------------
test("P216 §12 — the transition matrix is unchanged", () => {
  assert.equal(canTransition("pending", "paid"), true, "direct settle stays allowed");
  assert.equal(canTransition("approved", "paid"), true);
  assert.equal(canTransition("approved", "rejected"), true);
  assert.equal(canTransition("pending", "approved"), true);
  assert.equal(canTransition("cancelled", "paid"), false);
  const res = transitionPayout(
    { id: "t1", uid: "u", aid: "a", status: "paid", amountUsd: 100, createdAt: 1, updatedAt: 1, history: [] } as never,
    "paid", { by: "x", now: 2 },
  );
  assert.equal(res.ok, false, "transitionPayout refuses paid → paid (idempotent by construction)");
});

// ---- P216 owner brief: modal copy + particles --------------------------------
test("P216 owner copy — the modal says exactly what the brief demands", () => {
  for (const marker of [
    "Payout approved!", "Congratulations, Trader!", "Your hard work has paid off.",
    "Payout approved to balance", "Added to your InspireTrade Wallet.",
  ]) assert.ok(modal.includes(marker), `modal carries "${marker}"`);
  assert.ok(modal.includes("+$"), "the credited amount is the +$X.XX hero");
  assert.ok(modal.includes("framer-motion") || modal.includes("motion.span"), "gold particles ride the existing framer-motion (no new dependency)");
  assert.ok(modal.includes("useReducedMotion"), "reduced-motion users keep the static card");
});

// ---- P216 owner brief: certificate content ------------------------------------
test("P216 owner brief — the certificate sheet carries the required fields", () => {
  assert.ok(certPage.includes('kicker="InspireTrade"'), "INSPIRETRADE PAYOUT CERTIFICATE (kicker + uppercase title)");
  assert.ok(certPage.includes('["Prop account", cert.kindLabel'), "Prop account type row");
  assert.ok(certPage.includes("Account size"), "Account size row");
  assert.ok(certPage.includes("cert.paidAt || cert.createdAt"), "the footer date is the APPROVAL date");
  assert.ok(certPage.includes("Verified payout"), "the verified-payout status statement");
  assert.ok(certExport.includes("metaRows"), "the download sheet matches the live sheet");
  for (const f of [certTemplate, certExport]) {
    assert.ok(f.includes("CEO &amp; Founder</p>"), "the signature reads CEO & Founder only");
    assert.ok(!f.includes("DeeYoRcee_Inspire"), "the DeeYoRcee Inspire words are removed");
  }
});

// ---- P216 owner request: 41-49 backgrounds reverted ---------------------------
test("P216 owner — the 41-49 per-level background gifts are removed", () => {
  const cosmetics = read("../shared/cosmetics.ts");
  for (const gone of ["lamborghini: 41", "mercedes: 42", "bmw: 43", "video:gold", "video:aurora", "video:nebula", "video:obsidian", "video:frost", "video:quantum"]) {
    assert.ok(!cosmetics.includes(gone), `cosmetics no longer offers ${gone}`);
  }
  assert.ok(cosmetics.includes("mountains: 40"), "level 40 keeps Mountains");
  assert.ok(cosmetics.includes("blindfold: 50"), "level 50 keeps Blindfold");
});
