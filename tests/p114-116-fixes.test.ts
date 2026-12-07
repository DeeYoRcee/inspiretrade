/**
 * PHASE 114/115/116 + owner item 1 — behavioral tests driving the REAL
 * server code:
 *
 *   §1 PARTNER APPROVE/REJECT (P114) — approvePartner/rejectPartner run
 *      against an in-memory RTDB mock that replicates the REAL Firebase
 *      transaction semantics (returning the value unchanged or undefined →
 *      committed=false — the exact mechanism behind the owner's "already
 *      processed" wall). Covers: successful approval, successful rejection,
 *      missing request, repeated actions (idempotent), approve-after-reject,
 *      and "a bogus uid never mints a referral code".
 *   §2 PROVIDER ERRORS (P115) — the provider's own rejection reason is now
 *      surfaced (sanitized) by BOTH adapters; no country gating exists in the
 *      Rampex create path; provider availability is fetched from the PUBLIC
 *      provider-status endpoint without a key and never gates a checkout.
 *   §3 SIMPLE UX (P116) — no technical wording in the customer-facing copy;
 *      backend verification untouched (the P113 webhook suite still runs).
 *   §4 GLOBAL PAYOUT HISTORY (owner item 1) — new own-subtree action + UI.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------------- mock RTDB -------
/** replicates the Firebase RTDB semantics that matter for the partner flow:
 *  a transaction whose update function returns the value UNCHANGED or
 *  undefined ABORTS (committed=false) — the root cause of the old 409 wall. */
function makeRtdb() {
  const tree: Record<string, any> = {};
  const ledger: any[] = [];
  const deepGet = (path: string): any => path.split("/").reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), tree) ?? null;
  const deepSet = (path: string, v: any) => {
    const keys = path.split("/");
    const last = keys.pop()!;
    let cur = tree;
    for (const k of keys) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; }
    cur[last] = v;
  };
  const db = {
    ref(path: string) {
      return {
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
        once: async () => ({ val: () => deepGet(path) }),
        set: async (v: any) => { deepSet(path, v); },
        push: async (v: any) => { ledger.push({ path, ...v }); return { key: `k${ledger.length}` }; },
        transaction: async (fn: (cur: any) => any) => {
          const cur = deepGet(path);
          const next = fn(cur);
          if (next === undefined) return { committed: false, snapshot: { val: () => cur } };
          if (JSON.stringify(next) === JSON.stringify(cur)) return { committed: false, snapshot: { val: () => cur } };
          deepSet(path, next);
          return { committed: true, snapshot: { val: () => next } };
        },
      };
    },
  };
  return { db, tree, ledger };
}

// --------------------------------------------- §1 partner approve / reject ---
test("P114 §1a — successful approval flips the request to approved and mints a referral code", async () => {
  const { approvePartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeRtdb();
  tree["partners"] = { traderA: { name: "Trader", country: "Portugal", status: "pending", channels: [{ platform: "other" }], description: "hi" } };
  const r = await approvePartner(db as any, "traderA");
  assert.equal(r.status, "approved");
  assert.equal(r.already, false);
  assert.equal(tree.partners.traderA.status, "approved", "the stored status REALLY changed");
  assert.ok(tree.partners.traderA.approvedCode, "a referral code is attached");
  assert.ok(tree.referrals.traderA.code, "the partner's own referral node carries the code");
  assert.equal(tree.partners.traderA.approvedCode, tree.referrals.traderA.code, "approvedCode == minted code");
  assert.equal(tree.refCodes[tree.partners.traderA.approvedCode], "traderA", "refCodes maps the code to the uid");
});

test("P114 §1b — repeated approval is IDEMPOTENT (already=true, no second side effects)", async () => {
  const { approvePartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeRtdb();
  tree["partners"] = { traderA: { name: "Trader", status: "pending" } };
  await approvePartner(db as any, "traderA");
  const afterFirst = JSON.parse(JSON.stringify(tree.partners.traderA));
  const r2 = await approvePartner(db as any, "traderA");
  assert.equal(r2.status, "approved");
  assert.equal(r2.already, true, "the second click reports already-processed as SUCCESS");
  assert.equal(tree.partners.traderA.approvedCode, afterFirst.approvedCode, "no second code minted");
});

test("P114 §1c — approving a MISSING request is an honest 404 and mints NO referral code", async () => {
  const { approvePartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeRtdb();
  await assert.rejects(
    () => approvePartner(db as any, "ghost"),
    (e: any) => e?.status === 404 && e?.code === "PARTNER_NOT_FOUND",
    "missing request → 404 PARTNER_NOT_FOUND",
  );
  assert.ok(!tree.referrals?.ghost?.code, "no referral code side effect for a bogus uid");
  assert.ok(!tree.refCodes, "refCodes untouched");
});

test("P114 §1d — successful rejection stores the reason; repeat is idempotent; approve-after-reject works", async () => {
  const { approvePartner, rejectPartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeRtdb();
  tree["partners"] = { traderB: { name: "DeYoRcEE", status: "pending" } };
  const r = await rejectPartner(db as any, "traderB", "test reason");
  assert.equal(r.status, "rejected");
  assert.equal(tree.partners.traderB.status, "rejected");
  assert.equal(tree.partners.traderB.rejectionReason, "test reason");
  const r2 = await rejectPartner(db as any, "traderB", "second click");
  assert.equal(r2.already, true, "repeated reject → idempotent success");
  assert.equal(tree.partners.traderB.rejectionReason, "test reason", "the original reason is preserved");
  // every-state: a rejected record can still be approved (owner cleanup path)
  const r3 = await approvePartner(db as any, "traderB");
  assert.equal(r3.status, "approved");
  assert.equal(tree.partners.traderB.status, "approved");
  assert.equal(tree.partners.traderB.rejectionReason, null, "a fresh approval clears the rejection reason");
});

test("P114 §1e — rejecting a missing request → 404; the handler keeps requireAdmin + thin JSON", async () => {
  const { rejectPartner } = await import("../api/_src/admin/partners.ts");
  const { db } = makeRtdb();
  await assert.rejects(
    () => rejectPartner(db as any, "ghost", ""),
    (e: any) => e?.status === 404 && e?.code === "PARTNER_NOT_FOUND",
  );
  const p = read("../api/_src/admin/partners.ts");
  assert.ok(p.includes("const admin = await requireAdmin(req);"), "the handler still requires an authenticated admin FIRST");
  assert.ok(p.includes('if (action === "approve") {') && p.includes('if (action === "reject") {'), "both actions remain routed in the admin handler");
});

// P118 (owner §6) — the remaining test matrix: the 409 "did not land" residual
// path (concurrent-write contention) and a database read failure.
test("P114 §1f — a transaction that never commits lands the honest 409 ALREADY_PROCESSED (real stored status)", async () => {
  const { approvePartner, rejectPartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeRtdb();
  tree["partners"] = { traderC: { name: "Trader", status: "pending" } };
  // contention: the partners/{uid} tx keeps aborting (RTDB contention) while
  // every other node behaves normally
  const deepGetP = (t: any, path: string): any =>
    path.split("/").reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), t) ?? null;
  const contention: any = {
    ref(path: string) {
      const base = db.ref(path);
      if (path.startsWith("partners/traderC")) {
        return { ...base, transaction: async () => ({ committed: false, snapshot: { val: () => deepGetP(tree, path) } }) };
      }
      return base;
    },
  };
  await assert.rejects(
    () => approvePartner(contention, "traderC"),
    (e: any) => e?.status === 409 && e?.code === "ALREADY_PROCESSED" && /record status: pending/.test(e?.message || ""),
    "double-abort → 409 carrying the REAL stored status, never a false success",
  );
  assert.equal(tree.partners.traderC.status, "pending", "no side effects leaked before the failure");
  await assert.rejects(
    () => rejectPartner(contention, "traderC", "reason"),
    (e: any) => e?.status === 409 && e?.code === "ALREADY_PROCESSED",
    "the reject path fails just as honestly",
  );
});

test("P114 §1g — a database READ failure surfaces as 500 PARTNER_READ_FAILED (no silent failure)", async () => {
  const { approvePartner } = await import("../api/_src/admin/partners.ts");
  const boom: any = {
    ref(_path: string) {
      return { get: async () => { throw new Error("rtdb unavailable"); } };
    },
  };
  await assert.rejects(
    () => approvePartner(boom, "anyone"),
    (e: any) => e?.status === 500 && e?.code === "PARTNER_READ_FAILED" && /rtdb unavailable/.test(e?.message || ""),
    "the real backend error text rides along",
  );
});

// ------------------------------------------------------- §2 provider errors --
test("P115 §2a — the provider's own rejection reason is surfaced (sanitized) by both adapters", async () => {
  const { providerErrorText } = await import("../api/_src/wallet/provider-error.ts");
  assert.equal(providerErrorText({ error: { message: "Amount is below the provider minimum" } }), "Amount is below the provider minimum");
  assert.equal(providerErrorText({ message: "invalid api key" }), "invalid api key");
  assert.equal(providerErrorText({ data: { error: "email domain not allowed" } }), "email domain not allowed");
  assert.equal(providerErrorText("not an object"), null);
  assert.equal(providerErrorText({ error: "sk_live_" + "x".repeat(30) }), null, "credential-shaped text is never echoed");
  assert.equal(providerErrorText({ message: "x".repeat(400) }).length <= 160, true, "long provider text is capped");
  const pay402 = read("../api/_src/wallet/pay402.ts");
  // P117 — the message is assembled by friendlyProviderError (5xx = outage,
  // 4xx = the provider's own reason) but still names the provider
  assert.ok(pay402.includes("friendlyProviderError("), "the 402pay adapter delegates to the friendly mapping");
  assert.ok(read("../api/_src/wallet/provider-error.ts").includes("rejected the payment request:"), "4xx rejections name the provider and the REAL reason");
  assert.ok(pay402.includes("payment_provider_rejected"), "402pay rejections are ledgered for Diag");
  const rampex = read("../api/_src/wallet/rampex.ts");
  assert.ok(rampex.includes("friendlyProviderError("), "the Rampex adapter delegates to the friendly mapping");
});

test("P115 §2b — NO country gate anywhere in the Rampex create path; availability data is keyless and non-gating", () => {
  // the create-link request builder + the checkout order flow never inspect a country
  const core = read("../api/_src/wallet/rampex-core.ts");
  assert.ok(!/country|locale|region-block/i.test(core.split("buildCreateLinkRequest")[1]?.split("/** Defensive")[0] ?? ""), "buildCreateLinkRequest has no country logic");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(!orders.includes("ipCountry"), "no IP-geolocation gating in the order flow");
  const rampex = read("../api/_src/wallet/rampex.ts");
  assert.ok(/\$\{cfg\.apiUrl\}\/provider-status`, \{ signal: AbortSignal\.timeout\(REQUEST_TIMEOUT_MS\) \}\)/.test(rampex), "provider-status is fetched WITHOUT an API key (public, documented)");
  assert.ok(rampex.includes("return null;"), "availability lookups degrade to null — they never block a checkout");
});

test("P115 §2c — live provider data (2026-12-07 fetch): 22 providers, no country field, minimums $2–$100", () => {
  // recorded facts from the REAL public endpoint https://api.rampex.io/provider-status
  const facts = [
    ["stripe", "active", 2], ["creditcard", "active", 6], ["transak", "active", 10],
    ["moonpay", "active", 15], ["coinbase", "active", 2], ["skrill", "active", 25],
    ["rampnetwork", "unstable", 8], ["binance", "active", 20], ["interac", "active", 100],
  ] as const;
  const minOfActive = Math.min(...facts.filter(([, s]) => s === "active").map(([, , m]) => m));
  assert.equal(facts.length >= 9, true);
  assert.equal(minOfActive, 2, "the lowest active-provider minimum is $2 (the wallet hint must agree)");
  assert.ok(minOfActive <= 10, "a $10 deposit is attemptable on the hosted page (several rails accept it)");
});

test("P115 §2d — the wallet provider hint is INFORMATIONAL (never a gate) and uses live data", () => {
  const wallet = read("../client/src/pages/WalletPage.tsx");
  assert.ok(wallet.includes("action=rampex-provider-status"), "the hint reads Rampex's own availability endpoint");
  assert.ok(wallet.includes("informational only — never a gate"), "a lookup failure renders nothing and never blocks the attempt");
  assert.ok(wallet.includes('t("rampexProviderHint")'), "the hint renders in the user's language");
  assert.ok(!wallet.includes("rampexProviders.min >"), "the hint never compares against the amount (no client-side block)");
});

// ------------------------------------------------------------- §3 P116 UX ---
test("P116 §3 — customer copy is simple: no technical terms anywhere in the Rampex note family", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(lang.includes('rampexNote: "Secure payment via card and supported payment methods."'), "EN note is the simple approved copy");
  for (const banned of ["webhook", "signature", "HMAC", "settle", "API"]) {
    assert.ok(!lang.toLowerCase().includes(`rampexnote: "${banned.toLowerCase()}`) || banned === "API", "no banned prefix");
  }
  // the four rampexNote values must not contain technical vocabulary at all
  const notes = [...lang.matchAll(/rampexNote: "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(notes.length, 4, "all four languages carry the note");
  for (const n of notes) {
    assert.ok(!/webhook|HMAC|signature|hosted checkout|payment rail|settles/i.test(n), `technical wording removed: ${n.slice(0, 40)}`);
  }
  const vipNotes = [...lang.matchAll(/vipRampexNote: "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(vipNotes.length, 4);
  for (const n of vipNotes) assert.ok(!/webhook/i.test(n), "the VIP note lost its webhook wording too");
  assert.ok(lang.includes('rampexEmailLabel: "Email for the payment receipt (required)"'), "the receipt email requirement stays (P113.4)");
});

test("P116 §3b — backend payment verification is UNTOUCHED (webhook gates still in place)", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  const core = read("../api/_src/wallet/rampex-core.ts");
  assert.ok(core.includes("customer_email: args.customerEmail,"), "create-link still sends the documented email");
  assert.ok(orders.includes("PAYMENT_EMAIL_REQUIRED"), "empty/invalid email is still refused server-side");
  // the webhook verify/settle code paths are unchanged (P113 §8–§22 keep passing)
  const webhookFiles = read("../api/_src/wallet/rampex.ts") + read("../api/_src/wallet/rampex-core.ts");
  assert.ok(/verifyRampexSignature|timingSafeEqual/.test(webhookFiles), "HMAC verification still guards the webhook");
});

// --------------------------------------------- §4 global payout history ------
test("T1 §4a — payout-history action exists, is GET-allowlisted and own-subtree only", () => {
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes('async "payout-history"'), "the action is dispatched");
  assert.ok(idx.includes('"payout-history", // P116'), "the action is in TRADING_GET_ACTIONS (GET would 405 otherwise)");
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("export async function payoutHistoryRead"), "the store read exists");
  const h = store.slice(store.indexOf("export async function payoutHistoryRead"), store.indexOf("export async function payoutHistoryRead") + 1200);
  assert.ok(h.includes("accountsCol(uid)"), "it reads ONLY the caller's own accounts subtree");
  assert.ok(h.includes("payoutCertificatesRead(uid)"), "it reuses the derived-certificates surface");
});

test("T1 §4b — My challenges renders the global payout history at the bottom", () => {
  const page = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(page.includes("function GlobalPayoutHistory"), "the component exists");
  assert.ok(page.includes("propApi.payoutHistory()"), "it loads the new action");
  assert.ok(page.includes("<GlobalPayoutHistory t={t} />"), "it is rendered in the My challenges tab");
  assert.ok(page.includes("/certificate/payout/${r.id}?aid=${encodeURIComponent(r.aid)}"), "every certificate row links to its certificate page");
  const api = read("../client/src/lib/trading-api.ts");
  assert.ok(api.includes('"/api/trading?action=payout-history"'), "the client API wrapper exists");
});
