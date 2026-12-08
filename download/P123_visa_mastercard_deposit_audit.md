# P123 — COMPLETE VISA / MASTERCARD DEPOSIT FORENSIC AUDIT (AUDIT ONLY)

**Date:** 2026-12-08 · **Scope:** 402pay + Rampex rails, wallet backend, Wallet frontend · **No code was changed, no commit, no deployment.**
**Method:** full read of `api/_src/wallet/*` (pay402-core 354L, pay402 205L, rampex-core 427L, rampex 109L, orders 1028L, index 259L, deposit/withdraw, admin/pay-probe), `client/src/pages/WalletPage.tsx`, shared wallet constants — plus one public-docs fetch of `rampex.io/api-docs` (live, 2026-12-08). Prior verified-live evidence from P76/P84/P90/P97/P98.5/P113/P115 phases is cited as fact. **No secret values were read or printed; no real transactions were made.**

---

## A. Can a customer in Uzbekistan currently deposit with an ordinary Visa card?

**Via 402pay — NO (broken provider-side, evidence-verified).** The card rail inside 402pay's hosted checkout hands the customer to 402pay's card **partner (Meld, meldcrypto.com)**, and since **2026-11-30 every handoff lands on Meld's own "This link is no longer supported"** page. This was proven live in P97: a fresh documented `POST /payments` (201) + documented card checkout (`POST /checkouts`, rail=card) traced its `card.payment_url` redirecting to meldcrypto.com showing the dead-link text. Everything on InspireTrade's side was verified correct at the same time (fresh payment, fresh URL, `fee_payer=business` echoed, account settings `card_available=true`).
- The client marks the route with `cardRouteOk` (from the health probe), but today the honest answer for an Uzbek Visa card through 402pay is: **checkout can be created, the card step leads to a dead partner page**.

**Via Rampex — NOT CONFIRMED (no evidence either way).** Rampex's own API docs **never name Visa or Mastercard**. Card-like payments arrive only through its **on-ramp providers** inside the hosted checkout (MoonPay, Mercuryo, Transak, Topper, Unlimit, Guardarian, Banxa, Alchemy Pay, Simplex, Wert, …25+). Those third parties typically accept Visa/MC in many countries — **but Uzbekistan availability is a per-provider property and is NOT documented by Rampex.** Claiming Uzbek Visa support would be an assumption, so this audit does not claim it.

## B. Can a customer in Uzbekistan currently deposit with Mastercard?

Same answer as A: **402pay — no (dead card partner, verified); Rampex — unconfirmed** (same per-provider caveat; nothing Rampex-side names Mastercard). Mastercard and Visa behave identically here because both rails treat "card" as a single abstraction (`rail: "card"` at 402pay; provider choice inside Rampex's hosted page).

## C. Which provider actually supports these payment rails for Uzbekistan?

**Neither is proven.** Verified facts:
- **402pay** supports a card *rail* conceptually (`crypto` mandatory + `card` toggle in `accepted_rails`, PATCHable via `PATCH /settings/checkout`), but its current card partner is dead → **no provider today delivers working Visa/MC for Uzbekistan through our two rails.**
- **Rampex** supports **crypto settlement** (merchant receives USDC on Polygon; customers pay via crypto or via the hosted multi-provider on-ramp page). Its docs state **no country restriction list** — "No KYC Required", targeted at high-risk merchants. On-ramp providers (e.g., MoonPay/Transak/Mercuryo) are the only plausible Visa/MC path for an Uzbek cardholder, subject to each provider's own geo rules.
- A separate fact from the docs probe: some Rampex on-ramps are geo-locked in the opposite direction (Stripe "USA only", Interac "CAD only", UPI "INR only", Revolut "EUR", Klarna "SEK") — none of these help Uzbekistan.

## D. Exact technical / provider-side issue preventing successful deposits

| # | Layer | Issue | Status |
|---|---|---|---|
| 1 | 402pay card rail | **Card partner (Meld) dead-link** — "This link is no longer supported" at checkout handoff. Fresh-checkout trace verified live (P97). Everything on our side verified correct. | **PROVIDER-SIDE, confirmed** |
| 2 | Rampex | No documented card-network support and no Uzbekistan coverage statement — card acceptance rides unverified third-party on-ramps. | **PROVIDER-SIDE, unverified** |
| 3 | Our backend | No blocker found: fail-closed config, webhook signature verification (constant-time, raw-body), event dedupe, exclusive settle claim, amount+currency mismatch parking, supersede logic — all present and correct. | none |
| 4 | Our frontend | No blocker found: amount validation ($10–$100,000), provider switch, Rampex email field with validation, resume-checkout, return-from-checkout poll, provider availability flags honored. | none |

## E. Fees and minimum amounts

**Our platform (server-enforced, `shared/wallet.ts`):** deposits `MIN_DEPOSIT_USD = $10`, `MAX_DEPOSIT_USD = $100,000`. `fee_payer: "business"` is pinned on **every** 402pay create (P84/P90): the customer pays exactly the displayed price; the platform absorbs 402pay's fee. Provider-reported fee facts are recorded verbatim (`reporting` block), never invented locally; a customer-side fee or a payer-echo mismatch parks a review flag (`feeArrangementProblem`).

**402pay:** fee rate is account-level (checkout settings expose `fee_payer`, `fees_waived`, `quote_minutes`; the probe whitelists them). No fixed rate is claimed in code. (The dashboard also offers a native card-to-crypto beta at 10% + $1 per pay402.ts comments — not selected by us.)

**Rampex (from rampex.io/api-docs, live fetch 2026-12-08):**
- Minimums: hosted **$1**; on-ramp providers from $2 (Stripe) to $100 (Interac/UPI); checkout caps at **$50,000**. Our own $10 floor applies on top.
- Fees: **provider fee 1–4% (avg 3%) + network settlement 1.00% + Rampex platform 1.00%** (master-partner cut 0–10%, merchant keeps 88–98%; docs example: $100.50 → payout $98.50). These are Rampex-side costs; customer surcharge depends on the on-ramp they pick.

## F. Simplest possible customer payment flow (today, without new code)

1. Wallet → "Instant deposit" → enter amount (≥ $10).
2. Pick a provider: **402pay** (hosted checkout; card step currently dead → a customer who must pay by card will hit the broken partner page; crypto rails still complete) or **Rampex** (hosted page + email).
3. `POST /api/wallet?action=checkout|rampex-checkout` (server validates amount, creates a pending `payments/{uid}` row + unique reference, `supersedeOlderPending` kills stale attempts) → `window.location.href = checkoutUrl`.
4. Customer pays on the hosted page.
5. Provider webhook (`pay-webhook` / `rampex-webhook`) → signature verified over the raw body → event dedupe (`payEvents/` / `rampexEvents/`) → settlement (`settle402Event` / `settleRampexEvent`): reference lookup (`payRefs/`, `rampexLinks/` reverse index) → currency=USD + amount match (else `mismatch` parked) → **exclusive `settleClaim` transaction** → balance credit / prop creation → status `paid`, ledger entry.
6. Browser redirect back to `/wallet?payment=success` only triggers a status poll — **a success redirect never credits anything** (webhook-only settlement).

The genuinely simplest *working* flow for an Uzbek cardholder today is: **Rampex hosted checkout → the customer picks any on-ramp provider that accepts Uzbek cards (if one does) or pays crypto** — because 402pay's card step is dead.

## G. Which provider InspireTrade should prioritize and why

**Prioritize Rampex as the primary deposit rail** — with eyes open:
1. It is the only rail with a live, reachable checkout end-to-end (402pay's card leg is a proven dead end until 402pay replaces its partner).
2. Multi-provider hosted page = the customer's on-ramp choice; Visa/MC acceptance becomes a per-customer reality wherever any of the 25+ on-ramps serves them, without us integrating anything.
3. Server-first evidence chain (order_id echo, status endpoint, provider-status) + settlement already audited (P113) — the integration is production-grade.
4. 402pay stays configured as the fallback rail for crypto payments and is auto-guarded by the card-partner health probe (remove/restore card rail, owner override per P98.5) — zero maintenance while it is broken.

Caveat to verify with Rampex directly (an account question, not a code question): which on-ramps currently serve Uzbekistan and whether the platform fee split changes for them.

## H. What must be fixed before accepting real customer deposits

Nothing blocks the rails that work today — the deposit path is safe and idempotent. The prioritized work:

1. **P0 — Resolve the 402pay card partner issue commercially** (owner action, not code): ask 402pay support when Meld handoff will be replaced, or enable the native card-to-crypto beta on the dashboard if acceptable at 10% + $1. Until then the health guard keeps customers off the dead page (keep the current behavior).
2. **P0 — Get written Uzbekistan coverage facts from Rampex** (which on-ramps accept UZ-issued Visa/MC; per-provider limits). The provider-status endpoint already surfaces live provider lists + minimums to the UI — extend the wallet UI (future phase, not this audit) to show "providers that accept cards in your country" once the facts are known.
3. **P1 — UX: stop advertising a broken card option.** The wallet tab is labeled "402pay" (i18n `payWithCard`, note "Card payment via 402pay…"). While `cardRouteOk === false`, show a small "card route temporarily unavailable — crypto/on-ramp works" hint (small frontend change, next phase).
4. **P1 — Reconciliation cron (defense in depth):** a periodic `GET /api-get-payment-status` sweep over pending Rampex rows older than N hours (and the 402pay equivalent) so a missed webhook can never strand a paid customer. Code today relies on webhook retries (~28h for 402pay, backoff for Rampex) — adding a sweep is cheap insurance.
5. **P2 — Record the Rampex fee split in our ledger** the way 402pay fee facts are recorded (payout_amount/received_amount already ride the webhook payload — persist them on settlement for financial audit).
6. **P2 — Optional: UZS display hint** (amount is USD-only by design; `currency-mismatch-parked` guards it).

## Facts vs. assumptions

**Verified facts (code read / live probes / official docs):** Meld dead-link (P97 live trace, still the P97-era verdict the guard acts on); 402pay contract + webhook scheme + fee_payer behavior (official docs, live echo); Rampex API contract + webhook vector + fees/minimums (rampex.io/api-docs live fetch 2026-12-08); our fail-closed config, signature verification (constant-time, raw-body, pre-parse), event dedupe nodes, exclusive settle claims, amount/currency mismatch parking, supersede/resume freshness, $10/$100k limits, business-pays pin; RTDB (not Firestore) payment records; browser redirect never credits.

**Assumptions (explicitly not verified):** whether any specific Rampex on-ramp accepts Uzbekistan-issued Visa/MC today; that Rampex's provider list is stable; that 402pay has not silently replaced Meld after the P97 probe (the probe re-runs live and would catch it — the health TTL is 10 min, so production self-corrects).

**Compliance with the constraints:** no code changed, no commit, no deploy; no real transactions; no secrets read or printed (env names only: `PAY402_SECRET_KEY`/`PAY402_API_KEY`, `PAY402_API_URL`, `PAY402_WEBHOOK_SECRET`, `RAMPEX_API_KEY`, `RAMPEX_API_URL`, `RAMPEX_WEBHOOK_SECRET`, `APP_URL`); webhook verification untouched; production config untouched.
