/**
 * P134 — P2P DEPOSIT SYSTEM + RAMEX REMOVAL pins (forensic audit).
 *
 * PART 1 removes the Rampex rail COMPLETELY (no disabled option, no hidden
 * integration — code gone, historical RTDB transaction rows preserved).
 * PART 2 keeps 402pay working without modifications. PART 3 adds the manual
 * "P2P / Bank Card Transfer" deposit method: owner-managed Visa/Uzcard card
 * details stored in the SERVER-ONLY platform settings (never hardcoded, never
 * in a public Firebase document, never in the bundle), private receipt
 * uploads, PENDING deposit requests, the EXISTING support thread as the
 * two-way chat, and the owner panel queue where approval credits the wallet
 * EXACTLY ONCE (atomic status claim) and rejection never credits.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const gone = (p: string): boolean => !existsSync(new URL(p, import.meta.url));

/** recursive source walk (no dist/bundles/node_modules) */
function walk(rel: string): string[] {
  const out: string[] = [];
  const abs = fileURLToPath(new URL(rel, import.meta.url));
  for (const name of readdirSync(abs)) {
    if (name.startsWith(".")) continue;
    const full = `${abs}/${name}`;
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(`${rel}/${name}`));
    else out.push(`${rel}/${name}`);
  }
  return out;
}

test("P134 §1 — Rampex is COMPLETELY removed from every shipped source tree", () => {
  assert.ok(gone("../api/_src/wallet/rampex-core.ts"), "rampex-core deleted");
  assert.ok(gone("../api/_src/wallet/rampex.ts"), "rampex adapter deleted");
  assert.ok(gone("../client/src/lib/rampex-email.ts"), "client email validator deleted");
  assert.ok(gone("../scripts/rampex-apidocs-chunk.js") && gone("../scripts/rampex-docs-bundle.js"), "research debris deleted");
  assert.ok(gone("../tests/p113-rampex.test.ts"), "the rampex pin suite is gone (402pay pins re-homed)");
  // every remaining mention must be an explanatory P134 note, not code
  for (const rel of ["../client/src", "../api/_src", "../shared"]) {
    for (const f of walk(rel)) {
      if (!/\.(ts|tsx|py)$/.test(f)) continue;
      const src = read(f.replace(/^\.\.\//, "../"));
      for (const [i, line] of src.split("\n").entries()) {
        if (!/rampex/i.test(line)) continue;
        const isExplanatory =
          /P134/.test(line) ||
          /P119/.test(line) ||
          /rampex removed|Rampex removed|REMOVED|retired Rampex|Rampex rail|removed entirely/i.test(line);
        assert.ok(isExplanatory, `${f}:${i + 1} still references Rampex in live code: ${line.trim().slice(0, 120)}`);
      }
    }
  }
  const index = read("../api/_src/wallet/index.ts");
  for (const action of ["rampex-checkout", "rampex-order", "rampex-vip", "rampex-provider-status", "rampex-webhook"]) {
    assert.ok(!index.includes(action), `the dispatcher no longer offers ${action}`);
  }
  const roles = read("../shared/roles.ts");
  assert.ok(!roles.includes("rampexEmergencyOff"), "the admin emergency switch field is gone");
  assert.ok(!read("../client/src/lib/platform-api.ts").includes("rampexEmergencyOff"), "the client settings shape dropped it");
  assert.ok(!read("../client/src/components/admin/PlatformAdmin.tsx").includes("rampexEmergencyOff"), "the owner-panel toggle is gone");
});

test("P134 §2 — 402pay rides on UNMODIFIED", () => {
  const core = read("../api/_src/wallet/pay402-core.ts");
  assert.ok(core.includes("verifyWebhookSignature"), "webhook verifier present");
  assert.ok(core.includes('fee_payer: "business"'), "business-pays enforcement intact");
  const index = read("../api/_src/wallet/index.ts");
  assert.ok(index.includes('case "checkout":') && index.includes('action === "pay-webhook")'), "checkout + webhook routing intact");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("export async function settle402Event"), "settlement intact");
  assert.ok(orders.includes('provider: "402pay"'), "checkout creation intact");
  assert.ok(orders.includes("economy/${payment.uid}/coins"), "credit path intact");
});

test("P134 §3 — p2p server actions: config from server-only settings, PRIVATE receipts", () => {
  const p2p = read("../api/_src/wallet/p2p.ts");
  assert.ok(p2p.includes("getPlatformSettings()"), "card details come from the server-only platform settings");
  assert.ok(p2p.includes("P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024"), "receipts capped at 3 MB decoded");
  assert.ok(p2p.includes("function sniffImageMime"), "magic-byte sniffing (declared mime never trusted)");
  for (const sig of ["0xff && b[1] === 0xd8", "0x89 && b[1] === 0x50", '"RIFF"', '"WEBP"']) {
    assert.ok(p2p.includes(sig), `magic bytes cover ${sig}`);
  }
  assert.ok(p2p.includes('createHash("sha256")'), "sha256 content-addressed receipt id");
  assert.ok(p2p.includes("depositReceipts/${hash}") || p2p.includes("`depositReceipts/${hash}`"), "receipts stored privately");
  assert.ok(p2p.includes("row.uid !== uid") && p2p.includes("FORBIDDEN"), "a receipt is visible to its OWNER only");
  assert.ok(p2p.includes("configured"), "the config reports whether cards are set");
  // no hardcoded card material anywhere in the p2p source
  assert.ok(!/\b\d{4}[ -]?\d{4}[ -]?\d{4}/.test(p2p), "no card number in p2p.ts");
});

test("P134 §4 — deposit request flow: PENDING, never auto-credits, opens the support thread", () => {
  const dep = read("../api/_src/wallet/deposit.ts");
  assert.ok(dep.includes('p2p: P2P_METHOD_LABEL') && dep.includes("P2P Credit Card Transfer"), "the p2p method label");
  assert.ok(dep.includes('"Visa (International)"'), "visa plan");
  assert.ok(dep.includes('"Uzcard (Uzbekistan)"'), "uzcard plan");
  assert.ok(dep.includes("RECEIPT_REQUIRED"), "a receipt is mandatory");
  assert.ok(dep.includes("receipt.uid !== user.uid"), "receipt ownership enforced at submission");
  assert.ok(dep.includes('status: "pending"'), "requests start PENDING");
  assert.ok(!dep.includes("economy/"), "submission NEVER touches the balance (no economy write)");
  assert.ok(dep.includes("makeP2pReference") && dep.includes("P2P-"), "unique human reference generated");
  assert.ok(dep.includes("supportInbox/${user.uid}") || dep.includes("`supportInbox/${user.uid}`"), "the EXISTING support thread receives the request");
  assert.ok(dep.includes("requestId") && dep.includes("receiptId"), "chat message carries request id + receipt");
  assert.ok(dep.includes("logLedger"), "the request is ledgered");
});

test("P134 §5 — owner approval credits EXACTLY once; rejection requires a reason and never credits", () => {
  const adm = read("../api/_src/admin/deposits.ts");
  assert.ok(adm.includes('cur.status !== "pending"'), "atomic status claim (double-approval impossible)");
  assert.ok(adm.includes("transaction((eco: any)") && adm.includes("coins: (eco?.coins || 0) + (current.amount || 0)"), "the credit is an atomic economy transaction");
  assert.ok(adm.includes("REASON_REQUIRED"), "rejection requires a reason");
  assert.ok(adm.includes("transactionRef"), "owner records a transaction reference");
  assert.ok(adm.includes("processedBy") && adm.includes("processedAt"), "owner id + timestamp recorded");
  assert.ok(adm.includes("notifications/${targetUid}/deposit_${id}") || adm.includes("`notifications/${targetUid}/deposit_${id}`"), "the user is notified via the notification system");
  assert.ok((adm.match(/supportInbox\/\$\{targetUid\}/g) || []).length >= 2, "BOTH decisions post into the support thread");
  const receipt = read("../api/_src/admin/deposit-receipt.ts");
  assert.ok(receipt.includes("getAdminRole(user)") && receipt.includes("FORBIDDEN"), "the receipt inspector is admins-only");
  const idx = read("../api/_src/admin/index.ts");
  assert.ok(idx.includes('case "deposit-receipt":'), "the admin dispatcher wires the receipt endpoint");
});

test("P134 §6 — settings sanitizer caps the owner-entered card display strings", () => {
  const roles = read("../shared/roles.ts");
  assert.ok(roles.includes("p2pDeposit: {"), "the settings block exists");
  assert.ok(roles.includes("visaCard: str(raw?.p2pDeposit?.visaCard, 34)"), "card numbers capped at 34 chars");
  assert.ok(roles.includes("uzcardHolder: str(raw?.p2pDeposit?.uzcardHolder, 64)"), "holder names capped at 64 chars");
  assert.ok(roles.includes("instructions: str(raw?.p2pDeposit?.instructions, 500)"), "instructions capped at 500 chars");
});

test("P134 §7 — the wallet UI: P2P is a native method; the card data never ships in the bundle", () => {
  const wallet = read("../client/src/pages/WalletPage.tsx");
  assert.ok(wallet.includes('payProvider === "p2p" ? setP2pOpen(true)'), "selecting P2P opens the dedicated dialog");
  assert.ok(wallet.includes("<P2pDepositDialog"), "the dialog is rendered");
  assert.ok(wallet.includes('t("payWithP2p")'), "the method label is translated");
  assert.ok(!wallet.includes("rampex"), "no rampex left in the wallet");
  const dialog = read("../client/src/components/wallet/P2pDepositDialog.tsx");
  assert.ok(dialog.includes("/api/wallet?action=p2p-config"), "card details fetched from the AUTHED endpoint");
  assert.ok(dialog.includes("image/jpeg,image/png,image/webp"), "JPG/JPEG/PNG/WEBP only");
  assert.ok(dialog.includes("MAX_FILE_BYTES = 5 * 1024 * 1024"), "5 MB client-side limit (server re-validates at 3 MB after downscale)");
  assert.ok(dialog.includes("canvas.toDataURL"), "oversized screenshots are downscaled client-side");
  assert.ok(dialog.includes('"/api/wallet?action=p2p-upload"'), "the receipt goes to the private store");
  assert.ok(dialog.includes('"/api/wallet?action=deposit"'), "submission creates the request");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(lang.includes("I HAVE PAID — SUBMIT REQUEST"), "the submit button text is pinned");
  assert.ok(lang.includes("Your deposit request has been submitted. Please wait for owner verification."), "the confirmation text is pinned");
  assert.ok(!/[0-9]{4}[ -][0-9]{4}[ -][0-9]{4}/.test(dialog + lang), "no hardcoded card number in the P2P UI sources (the wallet 0000 withdraw mask is not data)");
});

test("P134 §8 — the request lives in the EXISTING support system (no parallel chat)", () => {
  const chat = read("../client/src/components/chat/GlobalChat.tsx");
  assert.ok(chat.includes("receiptId?: string"), "support messages carry a receipt id");
  assert.ok(chat.includes("/api/wallet?action=p2p-receipt"), "the user's receipt renders through the authed endpoint");
  const inbox = read("../client/src/components/admin/SupportInbox.tsx");
  assert.ok(inbox.includes("/api/admin?action=deposit-receipt"), "the owner's thread view fetches receipts admins-only");
  assert.ok(inbox.includes("initialUid"), "the Deposit Requests panel deep-links into a thread");
});

test("P134 §9 — owner panel: filter + search + receipt + approve/reject + chat jump", () => {
  const admin = read("../client/src/pages/AdminPage.tsx");
  assert.ok(admin.includes('depFilter === "all" || d.status === depFilter'), "status filters (pending/approved/rejected)");
  assert.ok(admin.includes('String(d.username || "").toLowerCase().includes(q)'), "search by username");
  assert.ok(admin.includes('String(d.reference || "").toLowerCase().includes(q)'), "search by request reference");
  assert.ok(admin.includes("openDepReceipt") && admin.includes("deposit-receipt"), "receipt inspector");
  assert.ok(admin.includes("rejectReason.trim().length < 3"), "reject requires a typed reason");
  assert.ok(admin.includes("openDepChat") && admin.includes('setAdminTab("support")') , "jump into the support conversation");
  assert.ok(admin.includes('action: "reject", reason: rejectReason.trim()'), "the reason travels with the rejection");
});

test("P135 §11 — prop purchase via P2P: server-priced request, approval creates the account ONCE", () => {
  const p2p = read("../api/_src/wallet/p2p.ts");
  assert.ok(p2p.includes("p2pPropSubmitAction") && p2p.includes("resolveChallenge(body || {})"), "the prop request reuses the SAME server-side validation/pricing");
  assert.ok(p2p.includes("computePropPriceUsd(challenge.priceSpec)") && p2p.includes("PRICE_UNSET"), "the client price is never trusted");
  assert.ok(p2p.includes('kind: "prop"') && p2p.includes("orderId"), "a PENDING prop request + a pending order row are created");
  assert.ok(p2p.includes("orderKeyGuard(uid, orderKey)"), "duplicate submissions are guarded");
  const idx = read("../api/_src/wallet/index.ts");
  assert.ok(idx.includes('case "p2p-prop":'), "the dispatcher wires p2p-prop");
  const adm = read("../api/_src/admin/deposits.ts");
  assert.ok(adm.includes("current.kind === \"prop\"") || adm.includes('current.kind === "prop"'), "approval branches on the request kind");
  assert.ok(adm.includes("createAccount(targetUid, ch.label || \"CHALLENGE\"") || adm.includes('createAccount(targetUid, ch.label || "CHALLENGE"'), "approval creates the challenge account (same settlement semantics as the 402pay webhook)");
  assert.ok(adm.includes('source: "p2p"'), "partner commission rides the p2p source");
  assert.ok(adm.includes("propXpForSize(ch.size)"), "purchase XP is granted");
  assert.ok(!adm.includes("coins: (eco?.coins || 0) + (current.amount || 0)" ) || adm.indexOf("isProp") < adm.indexOf("coins: (eco?.coins"), "the prop branch NEVER touches the coin balance");
  const prop = read("../client/src/components/prop/PropPurchaseDialog.tsx");
  assert.ok(prop.includes('payWith === "p2p"') && prop.includes('"/api/wallet?action=p2p-prop"' ) || prop.includes("mode=\"prop\"") || prop.includes('mode="prop"'), "the purchase dialog offers the P2P method through the prop-mode dialog");
});

test("P135 §12 (P137-updated) — the three wallpapers are wired into all THREE surfaces", () => {
  // P137 — the P135 video loops retire (rough in the terminal, edge-cropped);
  // the SAME three slots + ids now carry the owner-supplied static wallpapers
  // (cover-fit, centered — no gaps, no top/bottom cropping on any surface)
  for (const f of ["../client/public/backgrounds/fallen-crown.jpg", "../client/public/backgrounds/crimson-moon.jpg", "../client/public/backgrounds/gt3-rs.jpg"]) {
    assert.ok(existsSync(new URL(f, import.meta.url)), `${f} exists`);
  }
  for (const gone of ["../client/public/videos/fallen-knight.mp4", "../client/public/videos/warrior.mp4", "../client/public/backgrounds/rb22.jpg"]) {
    assert.ok(!existsSync(new URL(gone, import.meta.url)), `${gone} retired`);
  }
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(prof.includes(`id: "${id}"`), "profile catalog has " + id);
  const themes = read("../client/src/lib/theme-context.tsx");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(themes.includes(`"${id}"`), "THEMES has " + id);
  assert.ok(themes.includes('"fallen-knight", "warrior", "rb22"] as const'), "the three themes are premium (VIP set)");
  const backdrop = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(backdrop.includes('"/backgrounds/fallen-crown.jpg"') && backdrop.includes('"/backgrounds/crimson-moon.jpg"'), "theme backdrops wired to the owner images");
  assert.ok(backdrop.includes("THEME_IMAGES") && backdrop.includes('"/backgrounds/gt3-rs.jpg"'), "the GT3 RS image theme renders via THEME_IMAGES");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes('"bg:fallen-crown"') && chart.includes('"bg:crimson-moon"') && chart.includes('"bg:gt3-rs"'), "chart presets whitelisted");
  assert.ok(chart.includes('if (id === "video:fallen-knight") return "bg:fallen-crown";'), "legacy saved ids remap (never a blank layer)");
  const css = read("../client/src/index.css");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(css.includes(`:root[data-theme="${id}"]`), "css theme block " + id);
});

test("P134 §10 — Firebase security rules: receipts fully denied; requests read-own only", () => {
  const rules = JSON.parse(read("../database.rules.json"));
  const root = Object.keys(rules)[0] === "rules" ? rules.rules : rules;
  assert.ok(root.depositRequests, "depositRequests block exists");
  assert.equal(root.depositRequests.$uid[".read"], "$uid === auth.uid", "a user reads only their own requests");
  assert.equal(root.depositRequests.$uid[".write"], false, "requests are written ONLY by the server (admin SDK)");
  assert.equal(root.depositReceipts[".read"], false, "receipt blobs are NEVER client-readable");
  assert.equal(root.depositReceipts[".write"], false, "receipt blobs are NEVER client-writable");
  assert.equal(root.depositReceiptsIndex[".read"], false, "the receipt index is denied too");
});
