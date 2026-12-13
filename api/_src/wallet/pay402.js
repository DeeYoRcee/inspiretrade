/**
 * P76 — 402pay thin adapter (fetch + firebase HttpError only), verified
 * against the official docs: POST {api}/payments with a Bearer secret key,
 * decimal-string amount, success_url redirect; settlement exclusively via the
 * Standard-Webhooks signed webhook. Fail-closed: without PAY402_SECRET_KEY
 * (or the P75 alias PAY402_API_KEY) + PAY402_WEBHOOK_SECRET every call throws
 * PAYMENT_UNAVAILABLE and the manual-request paths keep working.
 */
import { HttpError, logLedger } from "../lib/firebase";
import { readPay402Config, buildCheckoutRequest, parseCheckoutResponse, parseFeeFacts, cardPartnerVerdict, RAILS_CRYPTO_ONLY, RAILS_CRYPTO_CARD, } from "./pay402-core";
import { providerErrorText, friendlyProviderError } from "./provider-error";
export function pay402Configured() {
    return readPay402Config() != null;
}
/**
 * Create a 402pay payment for `amountUsd` with our unique `reference`.
 * Returns { checkoutUrl, providerPaymentId, feeFacts } — the CLIENT is never
 * trusted: settlement happens exclusively through the verified webhook.
 * 402pay's own reference idempotency additionally guarantees a retried create
 * never makes a second live payment for the same reference. feeFacts carries
 * what the provider REPORTED (fee_payer echo, fee rates) — recorded verbatim,
 * never invented locally.
 */
export async function createCheckout(args) {
    const cfg = readPay402Config();
    if (!cfg)
        throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet — use the manual request or the wallet balance");
    const req = buildCheckoutRequest(cfg, args);
    let res;
    try {
        res = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) });
    }
    catch {
        throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider is unreachable, try again shortly");
    }
    let data = null;
    try {
        data = await res.json();
    }
    catch {
        data = null;
    }
    if (!res.ok) {
        // P115 — the owner reported 402pay "rejecting" checkout requests without
        // any usable reason: the provider's own error text (invalid key, amount
        // below minimum, account issue, …) used to be swallowed here. Surface it
        // (sanitized, never a raw dump) and ledger the rejection so the Diag
        // surface shows what the provider actually said.
        const detail = providerErrorText(data) || `HTTP ${res.status}`;
        try {
            await logLedger({ type: "payment_provider_rejected", provider: "402pay", status: res.status, detail, reference: String(args.reference) });
        }
        catch { /* audit is best-effort */ }
        throw new HttpError(res.status === 401 || res.status === 403 ? 502 : res.status, "PAYMENT_PROVIDER_ERROR", friendlyProviderError("402pay", res.status, detail));
    }
    const parsed = parseCheckoutResponse(data);
    if (!parsed.checkoutUrl) {
        throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider returned no checkout URL");
    }
    const feeFacts = parseFeeFacts(data?.data ?? data);
    // P90 §2 — the CREATE response echoes the payer the provider will use. If
    // it is not "business", the requested arrangement is unsupported on this
    // route/account — record the fact (auditable, no secrets) instead of
    // silently falling back to customer-paid fees. The checkout still opens:
    // the webhook settlement evidence is the authoritative record.
    if (feeFacts.feePayer && feeFacts.feePayer !== "business") {
        try {
            await logLedger({
                type: "fee_payer_echo_create", reference: String(args.reference),
                paymentId: parsed.paymentId, feePayerEcho: feeFacts.feePayer,
                customerFee: feeFacts.customerFee, provider: "402pay",
            });
        }
        catch { /* audit is best-effort — never block a checkout on it */ }
    }
    return { checkoutUrl: parsed.checkoutUrl, providerPaymentId: parsed.paymentId, feeFacts };
}
/**
 * PHASE 97 — probe the card-partner health with the DOCUMENTED flow only:
 * create a minimal $10 payment, open its card checkout (POST /checkouts,
 * rail=card, Idempotency-Key header), trace where the partner payment_url
 * leads (3 hops), then CANCEL the probe payment — no charge is ever possible
 * (no card, no customer), and no residue stays. Runs at most once per
 * CARD_PROBE_TTL_MS (the caller owns the RTDB-side caching/claim).
 */
export async function probeCardPartner() {
    const cfg = readPay402Config();
    if (!cfg)
        return { ok: true, checkedAt: 0, detail: "payments not configured — probe skipped" };
    const reference = `PROBE-${Date.now().toString(36).toUpperCase()}`;
    let paymentId = null;
    let checkoutUrl = null;
    try {
        const create = await fetch(`${cfg.apiUrl}/payments`, {
            method: "POST",
            headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                amount: "10.00", currency: "USD", fee_payer: "business", reference,
                description: "InspireTrade card-route health probe (canceled immediately)",
                success_url: `${process.env.APP_URL || "https://inspiretrade.site"}/wallet?payment=probe`,
                metadata: { probe: reference },
            }),
            signal: AbortSignal.timeout(15000),
        });
        const body = await create.json().catch(() => null);
        const inner = body?.data ?? body ?? {};
        paymentId = inner.id ?? null;
        checkoutUrl = inner.url ?? inner.checkoutUrl ?? null;
        if (!create.ok || !checkoutUrl) {
            return { ok: true, checkedAt: Date.now(), detail: `probe create failed (HTTP ${create.status}) — assuming healthy to avoid false negatives` };
        }
        // documented card checkout: reveals the partner page the pay page hands off to
        const code = String(new URL(checkoutUrl).pathname).split("/").filter(Boolean).pop() || "";
        const chk = await fetch(`${cfg.apiUrl}/checkouts`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json",
                "Idempotency-Key": `probe-card-${reference}`,
            },
            body: JSON.stringify({ payment_code: code, rail: "card", email: "probe@inspiretrade.site", country: "US" }),
            signal: AbortSignal.timeout(15000),
        });
        const chkBody = await chk.json().catch(() => null);
        const chkInner = chkBody?.data ?? chkBody ?? {};
        const rawCardUrl = chkInner?.card?.payment_url ?? null;
        if (!chk.ok || !rawCardUrl) {
            return { ok: true, checkedAt: Date.now(), detail: `card checkout probe failed (HTTP ${chk.status}) — assuming healthy to avoid false negatives` };
        }
        const cardUrl = rawCardUrl.startsWith("http") ? rawCardUrl : new URL(rawCardUrl, cfg.apiUrl).toString();
        // trace up to 3 manual redirects
        let current = cardUrl;
        let finalHost = null;
        let deadLinkText = false;
        for (let i = 0; i < 3; i++) {
            const res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (InspireTrade health probe)" }, signal: AbortSignal.timeout(15000) });
            const loc = res.headers.get("location");
            if (res.status >= 300 && res.status < 400 && loc) {
                current = loc.startsWith("http") ? loc : new URL(current).origin + loc;
                continue;
            }
            finalHost = new URL(current).host;
            try {
                deadLinkText = /no longer supported/i.test(await res.text());
            }
            catch { /* body read failed — hops still decide */ }
            break;
        }
        return cardPartnerVerdict({ finalHost, deadLinkText });
    }
    catch (e) {
        // probe errors never take the card rail DOWN: a false "unavailable" would
        // block real payments; the dead partner state is the proven one we act on
        return { ok: true, checkedAt: Date.now(), detail: `probe error: ${String(e?.message || e).slice(0, 80)} — assuming healthy` };
    }
    finally {
        if (paymentId) {
            try {
                await fetch(`${cfg.apiUrl}/payments/${encodeURIComponent(paymentId)}/cancel`, {
                    method: "POST", headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000),
                });
            }
            catch { /* best-effort cleanup */ }
        }
    }
}
/**
 * PHASE 97 — documented settings write (PATCH /settings/checkout) to hide or
 * restore the card rail. Only "crypto" / "crypto"+card are ever sent; every
 * other setting is untouched. Returns true when the provider accepted it.
 */
export async function patchAcceptedRails(withCard) {
    const cfg = readPay402Config();
    if (!cfg)
        return false;
    try {
        const res = await fetch(`${cfg.apiUrl}/settings/checkout`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ accepted_rails: withCard ? RAILS_CRYPTO_CARD : RAILS_CRYPTO_ONLY }),
            signal: AbortSignal.timeout(10000),
        });
        return res.ok;
    }
    catch {
        return false;
    }
}
/** PHASE 97 — read the account's live accepted_rails (documented GET). */
export async function fetchAcceptedRails() {
    const cfg = readPay402Config();
    if (!cfg)
        return null;
    try {
        const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000) });
        if (!r.ok)
            return null;
        const body = await r.json().catch(() => null);
        const inner = body?.data ?? body ?? {};
        return Array.isArray(inner.accepted_rails) ? inner.accepted_rails.map(String) : null;
    }
    catch {
        return null;
    }
}
