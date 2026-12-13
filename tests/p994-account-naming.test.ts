/**
 * PHASE 99.4 — custom account naming + payout-approved announcement.
 * Sanitization matrix (shared logic = server authority), structural locks for
 * the rename surfaces, the certificate announcement and its downloads.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizeAccountName, accountDisplayName, accountMetaLine, ACCOUNT_NAME_MAX } from "../shared/account-name.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// name sanitizer — the exact matrix the spec demands
// ---------------------------------------------------------------------------

test("P99.4 names: the spec examples pass", () => {
  for (const n of ["My Gold Strategy", "London Session", "Long-Term Challenge", "XAUUSD Journey", "Phase-1 Sniper #3"]) {
    const v = sanitizeAccountName(n);
    assert.equal(v.ok, true, `${n} should pass`);
    assert.equal(v.name, n);
  }
});

test("P99.4 names: empty and blank are rejected", () => {
  assert.equal(sanitizeAccountName("").ok, false);
  assert.equal(sanitizeAccountName("   ").ok, false);
  assert.equal(sanitizeAccountName(null).ok, false);
  assert.equal(sanitizeAccountName(undefined).ok, false);
  assert.equal(sanitizeAccountName(42).ok, false);
});

test("P99.4 names: longer than 30 characters is rejected (not truncated)", () => {
  const long = "A".repeat(ACCOUNT_NAME_MAX + 1);
  assert.equal(sanitizeAccountName(long).ok, false);
  assert.equal(sanitizeAccountName(long).reason, "TOO_LONG");
  assert.equal(sanitizeAccountName("A".repeat(ACCOUNT_NAME_MAX)).ok, true);
});

test("P99.4 names: HTML/script injection is rejected outright", () => {
  for (const n of ["<script>alert(1)</script>", `x\`onerror=1\``, "a<b>c", "IMG<svg>"]) {
    const v = sanitizeAccountName(n);
    assert.equal(v.ok, false, `${n} must never be stored`);
    assert.equal(v.reason, "BAD_CHARS");
  }
});

test("P99.4 names: control characters are stripped, whitespace collapsed", () => {
  const v = sanitizeAccountName("My\t\u0000Gold\u001f  Strategy");
  assert.equal(v.ok, true);
  assert.equal(v.name, "My Gold Strategy");
});

test("P99.4 display: custom name leads, label is the fallback (backward compat)", () => {
  assert.equal(accountDisplayName({ customName: "Gold Scalping", label: "CHALLENGE" }), "Gold Scalping");
  assert.equal(accountDisplayName({ customName: null, label: "CHALLENGE" }), "CHALLENGE");
  assert.equal(accountDisplayName({ customName: "   ", label: "DEMO" }), "DEMO");
  assert.equal(accountDisplayName({ label: null }), "Account");
});

test("P99.4 meta line: `$10,000 · 2-Step · Phase 1 · ACTIVE` shape", () => {
  assert.equal(
    accountMetaLine({ startingBalance: 10000, challengeName: "2-Step", phase: 1, status: "active" }),
    "$10,000 · 2-Step · Phase 1 · ACTIVE",
  );
});

// ---------------------------------------------------------------------------
// structural locks — server + surfaces
// ---------------------------------------------------------------------------

test("P99.4 server: rename writes exactly ONE field, atomically, never label", () => {
  const store = read("../api/_src/trading/store.ts");
  const fn = store.slice(store.indexOf("export async function renameAccount"), store.indexOf("export async function resetAccount"));
  assert.ok(fn.includes("runTransaction"), "atomic transaction");
  assert.ok(fn.includes("tx.update(accRef, { customName: verdict.name })"), "single-field write");
  assert.ok(fn.includes("customName: null"), "null = explicit reset");
  assert.ok(!/tx\.update\((?:[^}]*)label/.test(fn), "the original label is never overwritten");
  assert.ok(fn.includes("BAD_ACCOUNT_NAME"), "invalid names are rejected with a clear error");
});

test("P99.4 server: route enforces ownership + rate limit", () => {
  const idx = read("../api/_src/trading/index.ts");
  const route = idx.slice(idx.indexOf('async "rename-account"'), idx.indexOf("async modify("));
  assert.ok(route.includes("requireAccountAccess(user, user.uid, requireAccountId(body))"), "authenticated ownership check");
  assert.ok(route.includes('rlGuard(user, "modify")'), "rate-limited");
});

test("P99.4 server: the account read carries customName (all surfaces see it)", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("customName: acc.customName ?? null,"), "serializer includes the field");
});

test("P99.4 UI: pencil + dialog exist in all three surfaces", () => {
  const term = read("../client/src/pages/TerminalPage.tsx");
  const mobile = read("../client/src/components/terminal/mobile/MobileTerminalShell.tsx");
  const prop = read("../client/src/pages/PropFirmPage.tsx");
  for (const [name, src] of [["terminal", term], ["mobile", mobile], ["prop firm", prop]] as const) {
    assert.ok(src.includes("AccountRenameDialog"), `${name} mounts the rename dialog`);
    assert.ok(src.includes("accountDisplayName"), `${name} shows the custom name`);
    assert.ok(src.includes("Rename this account") || src.includes("Rename this challenge"), `${name} has the pencil control`);
  }
});

test("P99.4 status safety: FAILED accounts stay FAILED (rename never touches status)", () => {
  const store = read("../api/_src/trading/store.ts");
  const fn = store.slice(store.indexOf("export async function renameAccount"), store.indexOf("export async function resetAccount"));
  assert.ok(!/status|balance|rules|failedReason/.test(fn.replace(/"[^"]*"/g, "")), "no status/balance/rules field is written by the rename path");
});

// ---------------------------------------------------------------------------
// payout certificate announcement
// ---------------------------------------------------------------------------

test("P99.4 payout: announcement modal + downloads + server-side ack", () => {
  const modal = read("../client/src/components/wallet/PayoutApprovedModal.tsx");
  assert.ok(modal.includes("Download PNG"), "PNG download button");
  assert.ok(modal.includes("Download PDF"), "PDF download button");
  assert.ok(modal.includes("/certificate/payout/"), "certificate deep link");
  assert.ok(modal.includes("certSeenAt: Date.now()"), "dismiss acks SERVER-side (never localStorage)");
  assert.ok(modal.includes("startsWith(\"Payout approved\")"), "fires on the owner's approve notification");
  const page = read("../client/src/pages/PayoutCertificatePage.tsx");
  assert.ok(page.includes("?dl=png") || page.includes('dl === "png"'), "?dl auto-download");
  // P117 — the capture pipeline moved into the shared fixed-size export module
  const exporter = read("../client/src/components/certificate/CertificateExport.tsx");
  assert.ok(page.includes("captureExportSheet") && exporter.includes('import("jspdf")'), "PDF via jsPDF (shared export pipeline)");
  assert.ok(exporter.includes('import("html-to-image")'), "PNG via html-to-image (shared export pipeline)");
});

test("P99.4 payout: the approve notification rides through the sync layer", () => {
  const nc = read("../client/src/lib/notification-center.ts");
  assert.ok(nc.includes('"system" | "payout"'), "payout category whitelisted");
  assert.ok(nc.includes("certSeenAt: n?.certSeenAt ?? null"), "certSeenAt survives the snapshot mapping");
});
