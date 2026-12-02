/**
 * PHASE 98.5 — admin-gated 402pay probe action (GET /api/admin?action=pay-probe).
 *
 * Replaces the P97 temporary token-guarded pay-diag (removed in a2cced7) with
 * a proper OWNER-PANEL surface: the platform dispatcher resolves the caller's
 * admin role and assertRole("pay-probe") allows ONLY super_admin (unknown
 * actions default to super_admin in the shared matrix). No hardcoded token,
 * no secrets in the output, no customer PII.
 *
 * Purpose — answer, with LIVE provider facts:
 *  1. What does GET /settings/checkout return (card_available, accepted_rails,
 *     fee_payer, fees_waived)?  [whitelisted via pickCheckoutSettings]
 *  2. Does a fresh documented card checkout still redirect to the dead Meld
 *     partner page?  [$10 probe payment created + card checkout session +
 *     redirect trace, then CANCELED — no charge is possible]
 *  3. What is the guard's current RTDB state (verdict/removedByUs/override)?
 *  4. What do the rails look like AFTER the guard ran (before vs after)?
 */
import { readPay402Config, pickCheckoutSettings } from "../wallet/pay402-core";
import { cardHealthAndRails } from "../wallet/orders";
import { rtdb } from "../lib/firebase";
import { assertRole } from "./platform-guard";
import type { AdminRole } from "../../../shared/roles";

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
      res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (InspireTrade health probe)" }, signal: AbortSignal.timeout(15000) });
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

export async function payProbe(role: AdminRole | null | undefined, res: any): Promise<void> {
  // super_admin ONLY (assertRole defaults unknown actions to super_admin)
  assertRole(role, "pay-probe");
  const cfg = readPay402Config();
  if (!cfg) {
    res.status(503).json({ ok: false, error: "PAY402_NOT_CONFIGURED", has: { key: !!String(process.env.PAY402_SECRET_KEY || process.env.PAY402_API_KEY || ""), webhook: !!String(process.env.PAY402_WEBHOOK_SECRET || "") } });
    return;
  }
  const out: any = { ok: true, apiBase: cfg.apiUrl, now: new Date().toISOString() };

  // 1 — documented settings read (BEFORE the guard runs)
  try {
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000) });
    out.settings = { httpStatus: r.status, body: r.ok ? pickCheckoutSettings(await r.json().catch(() => null)) : (await r.text()).slice(0, 300) };
  } catch (e: any) {
    out.settings = { error: String(e?.message || e).slice(0, 120) };
  }

  // 2 — minimal probe payment (business-paid, canceled right after): the only
  // way to see the CURRENT card-partner redirect without charging anyone
  const reference = `PROBE-${Date.now().toString(36).toUpperCase()}`;
  try {
    const r = await fetch(`${cfg.apiUrl}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: "10.00", currency: "USD", fee_payer: "business", reference,
        description: "InspireTrade pay-probe (canceled immediately)",
        success_url: "https://inspiretrade.site/wallet?payment=probe",
        cancel_url: "https://inspiretrade.site/wallet?payment=probe",
        metadata: { probe: reference },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* non-JSON error body */ }
    const inner = body?.data ?? body ?? {};
    const checkoutUrl: string | null = inner.url || inner.checkoutUrl || null;
    const create: any = {
      httpStatus: r.status,
      paymentId: inner.id ?? null,
      checkoutUrlHost: hostOf(checkoutUrl),
      feePayerEcho: inner.fee_payer ?? null,
      errorBody: r.ok ? null : text.slice(0, 400),
    };
    if (r.ok && checkoutUrl && inner.id) {
      // 2b — documented card checkout session (creates nothing chargeable)
      try {
        const code = String(new URL(checkoutUrl).pathname).split("/").filter(Boolean).pop() || "";
        const c = await fetch(`${cfg.apiUrl}/checkouts`, {
          method: "POST",
          headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `probe-card-${reference}` },
          body: JSON.stringify({ payment_code: code, rail: "card", email: "probe@inspiretrade.site", country: "US" }),
          signal: AbortSignal.timeout(15000),
        });
        const cText = await c.text();
        let cBody: any = null;
        try { cBody = JSON.parse(cText); } catch { /* non-JSON */ }
        const cInner = cBody?.data ?? cBody ?? {};
        const cardObj: any = cInner?.card ?? null;
        const rawCardUrl: string | null = cardObj?.payment_url ?? cardObj?.paymentUrl ?? null;
        const cardUrl = rawCardUrl ? (rawCardUrl.startsWith("http") ? rawCardUrl : new URL(rawCardUrl, cfg.apiUrl).toString()) : null;
        create.cardCheckout = {
          httpStatus: c.status,
          checkoutId: cInner?.id ?? null,
          rail: cInner?.rail ?? null,
          cardObjPresent: !!cardObj,
          cardObjFields: cardObj ? Object.keys(cardObj) : null,
          cardPaymentUrlHost: hostOf(cardUrl),
          errorBody: c.ok ? null : cText.slice(0, 300),
        };
        if (cardUrl) create.cardCheckout.redirectTrace = await traceRedirects(cardUrl);
      } catch (e: any) {
        create.cardCheckout = { error: String(e?.message || e).slice(0, 160) };
      }
      // 3 — documented cancel: the probe leaves no residue, nothing charged
      try {
        const cc = await fetch(`${cfg.apiUrl}/payments/${encodeURIComponent(String(inner.id))}/cancel`, {
          method: "POST", headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000),
        });
        create.cancelStatus = cc.status;
      } catch (e: any) {
        create.cancelStatus = `error:${String(e?.message || e).slice(0, 60)}`;
      }
    }
    out.create = create;
  } catch (e: any) {
    out.create = { error: String(e?.message || e).slice(0, 160) };
  }

  // 4 — the guard (probe-cached 10 min; provider writes only per the P98.5
  // owner-override rules) + the rails AFTER it ran
  try {
    const snap = await rtdb().ref("payHealth/cardPartner").get();
    const v = (snap.val() || {}) as any;
    out.guardBefore = {
      ok: v?.ok === true ? "yes" : v?.ok === false ? "no" : "unknown",
      checkedAt: v?.checkedAt ? new Date(Number(v.checkedAt)).toISOString() : null,
      detail: String(v?.detail || "").slice(0, 160) || null,
      rails: Array.isArray(v?.rails) ? v.rails : null,
      removedByUs: v?.removedByUs === true,
      ownerOverride: v?.ownerOverride === true,
    };
    out.guard = await cardHealthAndRails();
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(10000) });
    out.settingsAfterGuard = { httpStatus: r.status, body: r.ok ? pickCheckoutSettings(await r.json().catch(() => null)) : null };
  } catch (e: any) {
    out.guardError = String(e?.message || e).slice(0, 120);
  }

  res.status(200).json(out);
}
