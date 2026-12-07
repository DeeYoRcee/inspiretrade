/**
 * PHASE 113.4 — owner-reported fixes, all source-pinned (no live payments,
 * no live partner writes):
 *
 *   §1 Rampex receipt email (P113.4 brief): the email field shows for Rampex
 *      ONLY (deposit + prop + VIP), is prefilled from the authenticated
 *      account's verified email, client-validated with the SAME rule the
 *      server enforces, sent as customerEmail (server maps it into the
 *      documented customer_email field), kept across retries, and the CTA is
 *      disabled while the email is invalid.
 *   §2 Partners approve/reject: idempotent 200 on already-processed, honest
 *      404 on a missing record, one fresh retry after an unexpected abort,
 *      aborts ledgered for Diag, and the panel reloads even on errors.
 *   §3 Payout certificate name: profile.displayName (the trader's site name)
 *      comes BEFORE the @username handle in both certificate surfaces.
 *   §4 Payout panel: ACCOUNT TYPE renders Custom accounts, and the
 *      certificates history is scoped to the opened account.
 *   §5 Leaderboard milestone badge shows the LEVEL NUMBER with its band color.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------- §1 Rampex email (P113.4)
test("P113.4 §1a — Wallet deposit: email field for Rampex only, validated, sent, CTA gated", () => {
  const wallet = read("../client/src/pages/WalletPage.tsx");
  assert.ok(wallet.includes('payProvider === "rampex" && (\n                  <div className="space-y-1">'), "the email field renders ONLY while Rampex is selected");
  assert.ok(wallet.includes('customerEmail: depEmail.trim()'), "the Rampex checkout body carries customerEmail");
  assert.ok(!wallet.includes('action=checkout", { amount: Number(depAmount), customerEmail'), "the 402pay checkout body is unchanged (no email injected)");
  assert.ok(wallet.includes("(payProvider === \"rampex\" && !rampexEmailOk)"), "the deposit CTA is disabled while the email is invalid");
  assert.ok(wallet.includes("onAuthStateChanged(auth, (u) => { if (u?.email) setDepEmail((e) => e || u.email!); })"), "prefilled from the authenticated account's verified email");
  assert.ok(wallet.includes('import { isValidRampexEmail } from "@/lib/rampex-email"'), "client validation mirrors the server rule");
  assert.ok(wallet.includes("value={depEmail}"), "the email lives in component state → preserved across retries");
});

test("P113.4 §1b — Prop purchase: same email requirement on the rampex-order flow", () => {
  const dialog = read("../client/src/components/prop/PropPurchaseDialog.tsx");
  assert.ok(dialog.includes('"/api/wallet?action=rampex-order", { ...body, customerEmail: rampexEmail.trim() }'), "rampex-order body carries customerEmail");
  assert.ok(dialog.includes('payWith === "rampex" && !isValidRampexEmail(rampexEmail)'), "the CTA is disabled while the email is invalid");
  assert.ok(dialog.includes("onAuthStateChanged(auth, (u) => { if (u?.email) setRampexEmail((e) => e || u.email!); })"), "prefilled from the authenticated account's verified email");
  // the wallet + 402pay branches stay untouched
  assert.ok(dialog.includes('"/api/wallet?action=order-prop", body'), "wallet branch body unchanged");
  assert.ok(dialog.includes('"/api/wallet?action=order-checkout", body'), "402pay branch body unchanged");
});

test("P113.4 §1c → P119 (owner) — the rampex-vip rail is REMOVED from Premium (Whop only)", () => {
  const premium = read("../client/src/pages/PremiumPage.tsx");
  assert.ok(!premium.includes("rampex-vip"), "PremiumPage no longer calls the rampex-vip action");
  assert.ok(!premium.includes("rampexEmail") && !premium.includes("onRampexVip"), "the Rampex VIP UI block is fully removed");
  // the backend rail refuses too — the API cannot bypass the UI
  const walletIndex = read("../api/_src/wallet/index.ts");
  assert.ok(walletIndex.includes("RAMPEX_VIP_DISABLED"), "rampex-vip now refuses with RAMPEX_VIP_DISABLED");
  assert.ok(!walletIndex.includes("createVipRampexCheckout"), "the dispatcher no longer wires the VIP rail");
});

test("P113.4 §1d — client mirror == server rule; server maps customerEmail → documented customer_email", async () => {
  const { isValidCustomerEmail } = await import("../api/_src/wallet/rampex-core.ts");
  const { isValidRampexEmail } = await import("../client/src/lib/rampex-email.ts");
  const vectors: Array<[string, boolean]> = [
    ["customer@example.com", true],
    ["  Customer@Example.COM  ", true],
    ["no-at-marker", false],
    ["a@b", false], // no TLD part ≥2 chars
    ["a b@example.com", false], // whitespace
    ["", false],
    ["@example.com", false],
    ["user@example.co", true],
    [`${"x".repeat(315)}@example.com`, false], // >320 total length
  ];
  for (const [v, want] of vectors) {
    assert.equal(isValidRampexEmail(v), want, `client mirror of ${JSON.stringify(v.slice(0, 24))}`);
    assert.equal(isValidRampexEmail(v), isValidCustomerEmail(v), "client and server agree on every vector");
  }
  const core = read("../api/_src/wallet/rampex-core.ts");
  assert.ok(core.includes("customer_email: args.customerEmail,"), "the create-link request uses the documented customer_email field");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("PAYMENT_EMAIL_REQUIRED"), "the server still refuses (never fabricates) without a valid email");
  assert.ok(orders.includes("String(body?.customerEmail || \"\")"), "the server consumes the client-submitted customerEmail as the validated fallback");
});

// -------------------------------------- §2 partners approve/reject hardening
test("P113.4 §2 — approve/reject never hit the bare 409 wall again", () => {
  const p = read("../api/_src/admin/partners.ts");
  // P114 — the transition logic lives in the db-injected core functions
  const approve = p.slice(p.indexOf("export async function approvePartner"), p.indexOf("/** P114 — reject core"));
  assert.ok(approve.includes("if (!pre) {"), "approve pre-reads the record");
  assert.ok(approve.includes("PARTNER_NOT_FOUND"), "a missing record is an honest 404 (not a misleading 409)");
  assert.ok(approve.includes("if (!tx?.committed) tx = await txRun(db, `partners/${uid}`, approveTx);"), "one fresh retry after an unexpected abort");
  assert.ok(approve.includes('if (after?.status === "approved") {'), "already-approved (double click / stale panel) → idempotent success");
  assert.ok(approve.includes("partner_action_aborted"), "every residual abort is ledgered for Diag");
  const reject = p.slice(p.indexOf("export async function rejectPartner"), p.indexOf("export default handle"));
  assert.ok(reject.includes('existing.val()?.status === "rejected"'), "already-rejected → idempotent success");
  assert.ok(reject.includes("partner_action_aborted"), "reject aborts are ledgered too");
  const admin = read("../client/src/components/admin/PartnersAdmin.tsx");
  assert.ok(admin.includes("void load();"), "panel reloads on errors too — a stale row can never hide a processed partner");
});

// ------------------------------------ §3 certificate name = the trader's NAME
test("P113.4 §3 — certificates prefer profile.displayName over the @username handle", () => {
  const store = read("../api/_src/trading/store.ts");
  const summary = store.slice(store.indexOf("export async function payoutSummaryRead"), store.indexOf("export async function payoutCertificatesRead"));
  assert.ok(summary.includes('trader = typeof v.displayName === "string" ? v.displayName.trim() : "";'), "payoutSummaryRead tries the site name FIRST");
  assert.ok(summary.includes("v.username ?? v.usernameKey"), "the @username handle is only the fallback");
  const certs = store.slice(store.indexOf("export async function payoutCertificatesRead"), store.indexOf("export async function payoutCertificatesRead") + 1400);
  assert.ok(certs.includes("siteName"), "certificate history resolves the trader's site name once per call");
  assert.ok(certs.includes("acc.displayName || acc.challengeName || siteName || \"Trader\""), "history rows prefer account name → site name → Trader");
});

// ------------------------------------------- §4 payout panel scoping + type
test("P113.4 §4 — payout panel: Custom accounts render a type, cert history is account-scoped", () => {
  const page = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(page.includes('kindRaw === "custom" ? (account.challengeName || "Custom")'), "ACCOUNT TYPE no longer shows a bare dash for custom challenges");
  assert.ok(page.includes("account.challengeName || kindRaw || \"—\""), "an unknown kind still surfaces the challenge name instead of a bare dash");
  assert.ok(page.includes("certs.data?.certificates?.filter((c) => c.aid === account.id)"), "certificates history lists ONLY the opened account's certificates");
});

// ---------------------------------------------- §5 milestone badge → LVL n
test("P113.4 §5 — the shared milestone badge shows the LEVEL NUMBER in the band color", () => {
  const badge = read("../client/src/components/profile/MilestoneBadge.tsx");
  assert.ok(badge.includes("LVL {title.level}"), "the badge text is the level number");
  assert.ok(badge.includes("background: band.gradient ?? band.color"), "the milestone's level-band color is untouched");
  assert.ok(badge.includes(`Level \${title.level} milestone — \${title.name}`), "the tooltip still explains the title name");
});
