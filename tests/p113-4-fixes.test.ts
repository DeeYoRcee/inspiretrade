/**
 * PHASE 113.4 — owner-reported fixes, all source-pinned (no live payments,
 * no live partner writes):
 *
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
