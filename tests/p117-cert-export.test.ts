/**
 * P117 — device-independent certificate export + friendly provider-outage
 * messaging.
 *
 * §1 The owner reported certificates downloading in the VIEWING device's
 *    layout (phone → phone-shaped capture). The download now captures a
 *    FIXED 1123×794 desktop-proportioned sheet rendered off-screen with
 *    inline styles only — identical on every device.
 * §2 The owner's screenshot showed the new P115 error transparency working
 *    ("402pay rejected the payment request: HTTP 530"); 5xx answers are now
 *    framed as a temporary provider outage with a retry hint (the same
 *    endpoint answered 401/healthy minutes later — 530 was Cloudflare's
 *    origin-unreachable, not a rejection).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P117 §1a — the export sheets are fixed-size and INLINE-STYLE ONLY (no responsive classes)", () => {
  const s = read("../client/src/components/certificate/CertificateExport.tsx");
  assert.ok(!/\bsm:[a-z]/.test(s), "no Tailwind responsive classes inside the export sheet (media queries follow the VIEWPORT, not the container)");
  assert.ok(s.includes("EXPORT_W = 1123") && s.includes("EXPORT_H = 794"), "fixed A4-landscape pixel size");
  assert.ok(s.includes('left: "-20000px"'), "the export stage mounts off-screen but laid out (never display:none)");
  assert.ok(s.includes('position: "fixed"') && s.includes("boxSizing"), "layout comes from inline styles");
  assert.ok(s.includes("/logo.png") && s.includes("/signature.png"), "same brand assets as the on-screen sheet");
});

test("P117 §1b — both certificate pages capture the fixed export node, not the responsive sheet", () => {
  const cert = read("../client/src/pages/CertificatePage.tsx");
  const payout = read("../client/src/pages/PayoutCertificatePage.tsx");
  for (const [name, src] of [["CertificatePage", cert], ["PayoutCertificatePage", payout]] as const) {
    assert.ok(src.includes("captureExportSheet()"), `${name} captures the fixed export sheet`);
    assert.ok(src.includes('id="cert-export-node"'), `${name} mounts the export node`);
    assert.ok(src.includes("<ExportStage"), `${name} renders the off-screen stage`);
    assert.ok(!src.includes("pixelRatio: 4"), `${name} no longer captures the on-screen responsive node`);
  }
  assert.ok(cert.includes('exporting === "calendar"'), "the calendar has its own fixed export sheet");
  assert.ok(cert.includes("<CalendarExportSheet"), "calendar export sheet is wired");
  assert.ok(payout.includes("format: [297, 210]") || payout.includes("saveCapture"), "payout PDF path goes through the shared exact-A4 helper");
});

test("P117 §1c — the PDF page is EXACT A4 landscape (the fixed sheet matches its ratio)", async () => {
  const s = read("../client/src/components/certificate/CertificateExport.tsx");
  assert.ok(s.includes("format: [297, 210]"), "jsPDF page is exact 297×210 mm — no more aspect-ratio patches");
  // 1123/794 must equal 297/210 within 0.1% so the image fills the page without distortion
  const sheetRatio = 1123 / 794;
  const a4 = 297 / 210;
  assert.ok(Math.abs(sheetRatio - a4) / a4 < 0.001, `sheet ratio ${sheetRatio.toFixed(5)} matches A4 ${a4.toFixed(5)}`);
});

// ------------------------------------------------ §2 provider 5xx framing --
test("P117 §2a — 5xx provider answers read as a temporary outage with a retry hint", async () => {
  const { friendlyProviderError, providerErrorText } = await import("../api/_src/wallet/provider-error.ts");
  const m530 = friendlyProviderError("402pay", 530, "HTTP 530");
  assert.ok(/temporarily unreachable/.test(m530) && /530/.test(m530) && /try again/i.test(m530), "530 → outage + retry hint, not 'rejected'");
  assert.ok(!/rejected/.test(m530), "a 5xx is never framed as the customer's request being rejected");
  const m503 = friendlyProviderError("Rampex", 503, null);
  assert.ok(/temporarily unreachable/.test(m503) && /503/.test(m503), "503 → same framing");
  const m400 = friendlyProviderError("402pay", 400, "amount is below the provider minimum");
  assert.ok(m400.includes("amount is below the provider minimum"), "4xx keeps the provider's own reason");
  assert.equal(providerErrorText({ error: { code: "unauthenticated", message: "Sign in required." } }), "Sign in required.", "the live 402pay error shape parses");
});

test("P117 §2b — both adapters use the friendly mapping (and keep ledgering rejections)", () => {
  const pay402 = read("../api/_src/wallet/pay402.ts");
  const rampex = read("../api/_src/wallet/rampex.ts");
  assert.ok(pay402.includes("friendlyProviderError("), "402pay uses the friendly mapping");
  assert.ok(rampex.includes("friendlyProviderError("), "Rampex uses the friendly mapping");
  assert.ok(pay402.includes("payment_provider_rejected"), "the 402pay rejection ledger stays");
});
