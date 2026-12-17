// P181 — PRODUCTION E2E (part 1): a REAL account through the public
// identity API, then the REAL partner pipeline on production.
//   1) signUp (public) → real ID token
//   2) partner-info → not a partner yet
//   3) partner-apply → REAL application (status pending)
//   4) partner-promo-set → must refuse for non-approved (gate proof)
//   5) partner-banner-save → must refuse with NOT_A_PARTNER (gate proof)
// Admin approval is owner-only by design; the approved-partner code path is
// covered by tests/p181-partner-banner.test.ts driving the real handler 5/5.
const API_KEY = "AIzaSyDu3WOrGfGgBRyOdWdtePbs7WwKFHqCQtg";
const BASE = "https://inspiretrade.app";

const email = `p181banner${Date.now()}@inspiretrade-test.com`;
const password = "P181!test-" + Math.random().toString(36).slice(2, 10);

const signUp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password, returnSecureToken: true }),
}).then((r) => r.json());
if (!signUp.idToken) throw new Error("signUp failed: " + JSON.stringify(signUp).slice(0, 200));
console.log("1) real account created:", email, "uid:", signUp.localId.slice(0, 8) + "…");

const authed = (path, body) =>
  fetch(BASE + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${signUp.idToken}` },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

const info0 = await authed("/api/referral?action=partner-info");
console.log("2) partner-info (fresh account):", info0.status, "status =", info0.json?.status);

const apply = await authed("/api/referral?action=partner-apply", {
  name: "P181 Test Partner",
  country: "Uzbekistan",
  channels: [{ platform: "telegram", username: "p181_test", url: "https://t.me/p181_test", audience: 500 }],
  description: "Automated end-to-end test of the promo banner pipeline (P181). Safe to reject/delete.",
});
console.log("3) partner-apply:", apply.status, JSON.stringify(apply.json).slice(0, 120));

const promo = await authed("/api/referral?action=partner-promo-set", { code: "P181TEST" });
console.log("4) partner-promo-set as pending partner:", promo.status, promo.json?.error ?? "(unexpected ok)");

const banner = await authed("/api/referral?action=partner-banner-save", {
  code: "P181TEST",
  template: "neon-trading",
  seed: 7,
  data: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAiAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUF",
});
console.log("5) partner-banner-save as pending partner:", banner.status, banner.json?.error ?? "(unexpected ok)");

const checks = {
  accountReal: !!signUp.localId,
  infoFresh: info0.json?.status === null,
  applyAccepted: apply.status === 200,
  promoGated: promo.status === 403,
  bannerGated: banner.status === 403 && banner.json?.error === "NOT_A_PARTNER",
};
console.log("CHECKS:", JSON.stringify(checks));
const allOk = Object.values(checks).every(Boolean);
console.log(allOk ? "PROD E2E (part 1): ALL PASS" : "PROD E2E (part 1): FAIL");
process.exit(allOk ? 0 : 1);
