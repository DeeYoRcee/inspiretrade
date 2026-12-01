/**
 * PHASE 97 — TEMPORARY diagnostic action (token-guarded) in the wallet
 * dispatcher, removed again in the same phase once the evidence is captured.
 * Purpose: prove WHY the card rail lands on Meld's "This link is no longer
 * supported" — with LIVE provider facts, no secrets in the output, and NO
 * real charge (one $10 checkout session is created, inspected, then CANCELED
 * via the documented POST /payments/{id}/cancel).
 *
 * Evidence collected:
 *  1. GET /settings/checkout (documented) — card_available, accepted_rails,
 *     fee_payer, fees_waived, direct_crypto_enabled, p2p_enabled.
 *  2. POST /payments — the EXACT production create body (fee_payer=business),
 *     minimal $10.00 amount, unique DIAG reference → HTTP status, returned
 *     checkout url host, payment id, fee_payer echo, any error body.
 *  3. Redirect chain of the returned checkout url (5 hops max, manual
 *     redirect) + whether the final page contains "no longer supported".
 *  4. GET /payments?limit=5 (documented list) — the account's real recent
 *     payments: status, rail, url host, age (no customer PII).
 *  5. RTDB paymentIndex — our last 10 rows: status, createdAt, checkout host.
 *  6. The probe payment is canceled (documented) — no residue.
 */
import { readPay402Config, pickCheckoutSettings } from "./pay402-core";
import { cardHealthAndRails } from "./orders";
import { rtdb } from "../lib/firebase";

const DIAG_TOKEN = "5070dae7dd8d666cad2278db1f57ba0d";

const hostOf = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    return new URL(u).host + new URL(u).pathname.slice(0, 24);
  } catch {
    return "invalid-url";
  }
};

/** follow the redirect chain manually, report every hop (no secrets, no PII) */
async function traceRedirects(url: string): Promise<{ hops: Array<{ status: number; location: string | null }>; finalHost: string | null; deadLinkText: boolean; title: string | null }> {
  const hops: Array<{ status: number; location: string | null }> = [];
  let current = url;
  let finalHost: string | null = null;
  let deadLinkText = false;
  let title: string | null = null;
  for (let i = 0; i < 5; i++) {
    let res: Response | null = null;
    try {
      res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (InspireTrade diagnostic)" }, signal: AbortSignal.timeout(15000) });
    } catch (e: any) {
      hops.push({ status: -1, location: `fetch-error:${String(e?.message || e).slice(0, 60)}` });
      break;
    }
    const loc = res.headers.get("location");
    hops.push({ status: res.status, location: loc ? hostOf(loc.startsWith("http") ? loc : new URL(current).origin + loc) : null });
    if (res.status >= 300 && res.status < 400 && loc) {
      current = loc.startsWith("http") ? loc : new URL(current).origin + loc;
      continue;
    }
    finalHost = hostOf(current);
    try {
      const html = await res.text();
      deadLinkText = /no longer supported/i.test(html);
      const t = html.match(/<title[^>]*>([^<]{0,120})<\/title>/i);
      title = t ? t[1].trim() : null;
    } catch { /* body read failed — keep hop facts */ }
    break;
  }
  return { hops, finalHost, deadLinkText, title };
}

export async function payDiag(req: any, res: any): Promise<any> {
  const token = String(req.query?.token || req.headers["x-diag-token"] || "");
  if (token !== DIAG_TOKEN) return res.status(404).json({ error: "NOT_FOUND" });
  const cfg = readPay402Config();
  if (!cfg) return res.status(503).json({ ok: false, error: "PAY402_NOT_CONFIGURED", has: { key: !!String(process.env.PAY402_SECRET_KEY || process.env.PAY402_API_KEY || ""), webhook: !!String(process.env.PAY402_WEBHOOK_SECRET || "") } });

  const out: any = { apiBase: cfg.apiUrl, now: new Date().toISOString() };

  // 1 — documented settings read (BEFORE the guard runs)
  try {
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000) });
    out.settings = { httpStatus: r.status, body: r.ok ? pickCheckoutSettings(await r.json().catch(() => null)) : (await r.text()).slice(0, 300) };
  } catch (e: any) {
    out.settings = { error: String(e?.message || e).slice(0, 120) };
  }

  // 2 — EXACT production create body, minimal amount, unique DIAG reference
  const reference = `DIAG-${Date.now().toString(36).toUpperCase()}`;
  const createRes: any = { request: { amount: "10.00", currency: "USD", fee_payer: "business", reference, hasSuccessUrl: true, hasCancelUrl: true, metadataKeys: ["diag"] } };
  try {
    const r = await fetch(`${cfg.apiUrl}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: "10.00", currency: "USD", fee_payer: "business", reference,
        description: "InspireTrade diagnostic checkout (canceled immediately)",
        success_url: "https://inspiretrade.site/wallet?payment=diag", cancel_url: "https://inspiretrade.site/wallet?payment=diag",
        metadata: { diag: reference },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* non-JSON error body */ }
    const inner = body?.data ?? body ?? {};
    createRes.httpStatus = r.status;
    createRes.checkoutUrlHost = hostOf(inner.url || inner.checkoutUrl || null);
    createRes.paymentId = inner.id ?? null;
    createRes.feePayerEcho = inner.fee_payer ?? null;
    createRes.feeRateBps = inner.fee_rate_bps ?? null;
    createRes.expiresAt = inner.expires_at ?? null;
    createRes.errorBody = r.ok ? null : text.slice(0, 400);
    if (!r.ok) {
      out.create = createRes;
      out.note = "create failed — redirect trace skipped";
      return res.status(200).json(out);
    }

    // 3 — where does the returned checkout url actually lead?
    const checkoutUrl: string = inner.url || inner.checkoutUrl;
    createRes.redirectTrace = await traceRedirects(checkoutUrl);

    // 2b — documented POST /checkouts with rail=card: reveals the CARD
    // PARTNER page url (card.payment_url) that the pay page's card option
    // sends the customer to. Creating a checkout session is not a charge.
    try {
      const code = String(new URL(checkoutUrl).pathname).split("/").filter(Boolean).pop() || "";
      const r = await fetch(`${cfg.apiUrl}/checkouts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `diag-card-${reference}` },
        body: JSON.stringify({ payment_code: code, rail: "card", email: "diag@inspiretrade.site", country: "US" }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await r.text();
      let body: any = null;
      try { body = JSON.parse(text); } catch { /* non-JSON */ }
      const inner = body?.data ?? body ?? {};
      const cardObj: any = inner?.card ?? null;
      const rawCardUrl: string | null = cardObj?.payment_url ?? cardObj?.paymentUrl ?? null;
      // payment_url may be a relative API path — resolve it against the API origin
      const cardUrl: string | null = rawCardUrl
        ? rawCardUrl.startsWith("http")
          ? rawCardUrl
          : new URL(rawCardUrl, cfg.apiUrl).toString()
        : null;
      createRes.cardCheckout = {
        httpStatus: r.status,
        checkoutId: inner?.id ?? null,
        rail: inner?.rail ?? null,
        cardObjRaw: cardObj ? { status: cardObj?.status ?? null, provider: cardObj?.provider ?? null, partnerFields: Object.keys(cardObj) } : null,
        cardPaymentUrlHost: hostOf(cardUrl),
        cardPaymentUrlPresent: !!cardUrl,
        errorBody: r.ok ? null : text.slice(0, 300),
      };
      if (cardUrl) createRes.cardCheckout.redirectTrace = await traceRedirects(cardUrl);
    } catch (e: any) {
      createRes.cardCheckout = { error: String(e?.message || e).slice(0, 160) };
    }

    // 6 — documented cancel: the probe session must leave no residue
    try {
      const c = await fetch(`${cfg.apiUrl}/payments/${encodeURIComponent(String(inner.id))}/cancel`, {
        method: "POST", headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000),
      });
      createRes.cancelStatus = c.status;
    } catch (e: any) {
      createRes.cancelStatus = `error:${String(e?.message || e).slice(0, 60)}`;
    }
    out.create = createRes;
  } catch (e: any) {
    out.create = { error: String(e?.message || e).slice(0, 160) };
  }

  // 3b — PHASE 97: run the card-partner health guard in prod (probe cached
  // 10 min + documented rails PATCH on transitions), then re-read settings
  try {
    out.guard = await cardHealthAndRails();
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000) });
    out.settingsAfterGuard = { httpStatus: r.status, body: r.ok ? pickCheckoutSettings(await r.json().catch(() => null)) : null };
  } catch (e: any) {
    out.guardError = String(e?.message || e).slice(0, 120);
  }

  // 4 — documented payments list (real recent attempts, no PII)
  try {
    const r = await fetch(`${cfg.apiUrl}/payments?limit=5`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000) });
    const body = await r.json().catch(() => null);
    const rows = (body?.data ?? body) as any;
    const arr = Array.isArray(rows) ? rows : rows?.data ?? [];
    out.recentPayments = (Array.isArray(arr) ? arr : []).slice(0, 5).map((p: any) => ({
      id: String(p?.id ?? "").slice(0, 12), status: p?.status ?? null, amount: p?.amount ?? null,
      urlHost: hostOf(p?.url ?? null), createdAt: p?.created_at ?? null, expiresAt: p?.expires_at ?? null,
      rail: p?.method?.rail ?? p?.rail ?? null, feePayer: p?.fee_payer ?? null,
    }));
  } catch (e: any) {
    out.recentPayments = { error: String(e?.message || e).slice(0, 120) };
  }

  // 5 — our own payment index (masked uids)
  try {
    const snap = await rtdb().ref("paymentIndex").limitToLast(10).get();
    const val = (snap.val() || {}) as Record<string, any>;
    out.ourPayments = Object.entries(val).slice(-10).map(([id, p]) => ({
      id: id.slice(0, 8), uid: String(p?.uid ?? "").slice(0, 6), kind: p?.kind ?? null,
      amountUsd: p?.amountUsd ?? null, status: p?.status ?? null, createdAt: p?.createdAt ?? null,
      reference: String(p?.reference ?? "").slice(0, 12),
    }));
  } catch (e: any) {
    out.ourPayments = { error: String(e?.message || e).slice(0, 120) };
  }

  return res.status(200).json(out);
}
