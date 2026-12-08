/**
 * POST /api/wallet?action=withdraw|deposit|checkout|order-prop|order-checkout|pay-webhook
 *
 * Single wallet serverless function (Vercel Hobby = max 12 functions).
 *
 * withdraw        — atomically reserves USD from the user's balance and stores
 *                   a pending withdrawal request (processed via /api/admin?action=withdrawals).
 * deposit         — in-app deposit REQUEST (no balance change): the owner
 *                   approves via /api/admin?action=deposits and the balance is
 *                   credited then.
 * checkout        — P75 402pay deposit hosted-checkout (server-created, unique
 *                   reference); credits ONLY via the verified webhook.
 * order-prop      — P75 buy a prop challenge with the wallet balance (server
 *                   pricing incl. the burn-after-payout +25% modifier).
 * order-checkout  — P75 buy a prop challenge via 402pay (pending order +
 *                   hosted checkout; settled by the webhook only).
 * pay-webhook     — P75 402pay webhook: HMAC-verified over the RAW body
 *                   (pay402-core), idempotent settlement (deposits credit the
 *                   balance, prop orders create the challenge account).
 *                   Never trusts a browser success redirect.
 * pay-status      — P84 §5 the authed user's payment rows (pending rows carry
 *                   checkoutUrl so the wallet page can resume a checkout).
 * highriskpay-    — P130 HighRiskPay deposits (hosted checkout is crypto-
 *   checkout         primary; card attempted via the provider's on-ramp when
 *                    active — P131): the same
 *   checkout         architecture (pending row + hosted checkout; credited
 *                    ONLY by the verified webhook — a redirect never credits).
 * highriskpay-    — P130 webhook: signature-verified over the RAW body
 *   webhook          (highriskpay-core, the SDK's `90to-signature` scheme),
 *                    idempotent settlement. Never trusts a browser redirect.
 */
import withdraw from "./withdraw";
import deposit from "./deposit";
import {
  createDepositCheckout, createPropCheckout, createPropOrderWallet, settle402Event, listUserPayments,
  createDepositRampexCheckout, createPropRampexCheckout, settleRampexEvent,
  rampexCheckoutEnabled, paymentProvidersInfo,
  createDepositHighRiskPayCheckout, settleHighRiskPayEvent,
} from "./orders";
import { readPay402Config, verifyWebhookSignature, normalizeWebhookEvent, pickCheckoutSettings } from "./pay402-core";
import { readRampexConfig, verifyRampexSignature, normalizeRampexEvent as normalizeRampex, parseProviderStatus } from "./rampex-core";
import { readHighRiskPayConfig, verifyWebhookSignature as verifyHighRiskPaySignature, normalizeWebhookEvent as normalizeHighRiskPay } from "./highriskpay-core";
import { fetchRampexProviderStatus } from "./rampex";
import { requireUser, assertPost, rtdb } from "../lib/firebase";

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function getAction(req: any): string {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
    // fall through to body
  }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  return String(body?.action || "withdraw");
}

/** read the raw request body when the stream is still available (whop pattern) */
async function readRawBody(req: any): Promise<string | null> {
  try {
    if (typeof req.body === "string" && req.body) return req.body;
    if (req.body === undefined || req.body === null) {
      if (req.readableEnded) return null;
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      return Buffer.concat(chunks).toString("utf8");
    }
    return null; // parsed object — the JSON.stringify fallback verifies instead
  } catch {
    return null;
  }
}

/** an unverifiable webhook delivery is ALWAYS rejected — never processed */
async function handlePayWebhook(req: any, res: any) {
  const cfg = readPay402Config();
  if (!cfg) return res.status(503).json({ error: "PAYMENT_UNAVAILABLE", message: "Payment provider is not configured" });
  const raw = await readRawBody(req);
  const candidates: string[] = [];
  if (raw) candidates.push(raw);
  if (req.body && typeof req.body === "object") {
    const s = JSON.stringify(req.body);
    if (s && !candidates.includes(s)) candidates.push(s);
  }
  // Standard Webhooks headers (the documented 402pay scheme)
  const webhookId = String(req.headers?.["webhook-id"] || "");
  const webhookTs = String(req.headers?.["webhook-timestamp"] || "");
  const sigHeader = String(req.headers?.["webhook-signature"] || "");
  const verified = candidates.some((c) => verifyWebhookSignature(c, sigHeader, cfg.webhookSecret, webhookId, webhookTs));
  if (!verified) {
    return res.status(401).json({ error: "BAD_SIGNATURE", message: "Webhook signature verification failed" });
  }
  const event = normalizeWebhookEvent(safeParse(raw || JSON.stringify(req.body || {})));
  // P76 — event-id dedupe (deliveries retry ~28h). Settlement itself is
  // already idempotent by the payment status; this marker avoids rework.
  if (event.eventId) {
    const evRef = rtdb().ref(`payEvents/${event.eventId}`);
    const seen = (await evRef.get()).val();
    if (seen) return res.status(200).json({ ok: true, action: "already-processed" });
    await evRef.set({ at: Date.now() }).catch(() => {});
  }
  const result = await settle402Event(event);
  return res.status(200).json({ ok: true, action: result.action });
}

/**
 * P113 — Rampex webhook: POST /api/wallet?action=rampex-webhook (provider →
 * server, no user token). HMAC-SHA256 over the RAW body (lowercase hex,
 * documented X-Rampex-Signature — the same value also arrives as
 * X-Webhook-Signature), constant-time compare, verified BEFORE any JSON
 * parsing. Unverifiable deliveries are ALWAYS rejected (401) — never
 * processed. Settlement is idempotent (event dedupe + exclusive claim) and
 * answers 2xx fast (Rampex retries with exponential backoff).
 */
async function handleRampexWebhook(req: any, res: any) {
  const cfg = readRampexConfig();
  if (!cfg) return res.status(503).json({ error: "PAYMENT_UNAVAILABLE", message: "Rampex is not configured" });
  const raw = await readRawBody(req);
  const candidates: string[] = [];
  if (raw) candidates.push(raw);
  if (req.body && typeof req.body === "object") {
    const s = JSON.stringify(req.body);
    if (s && !candidates.includes(s)) candidates.push(s);
  }
  const sig = String(req.headers?.["x-rampex-signature"] || req.headers?.["x-webhook-signature"] || "");
  if (!sig) return res.status(401).json({ error: "BAD_SIGNATURE", message: "Missing Rampex signature header" });
  const verified = candidates.some((c) => verifyRampexSignature(c, sig, cfg.webhookSecret));
  if (!verified) {
    return res.status(401).json({ error: "BAD_SIGNATURE", message: "Webhook signature verification failed" });
  }
  // signature OK — NOW parse
  const event = normalizeRampex(safeParse(raw || JSON.stringify(req.body || {})));
  // event dedupe: retried deliveries carry the same deterministic id
  if (event.eventId) {
    const evRef = rtdb().ref(`rampexEvents/${event.eventId.replace(/[.$#[\]/]/g, "_").slice(0, 180)}`);
    const seen = (await evRef.get()).val();
    if (seen) return res.status(200).json({ ok: true, action: "already-processed" });
    await evRef.set({ at: Date.now() }).catch(() => {});
  }
  const result = await settleRampexEvent(event);
  return res.status(200).json({ ok: true, action: result.action });
}

/**
 * P130 — HighRiskPay webhook: POST /api/wallet?action=highriskpay-webhook
 * (provider → server, no user token). Signature-verified over the RAW body
 * BEFORE any JSON parsing (the official SDK's verifyWebhook scheme: header
 * `90to-signature`, Stripe-style `t=<ts>,v1=<hex>` HMAC-SHA256 over
 * `{t}.{rawBody}` + the SDK's plain-hex fallback, ±300 s tolerance,
 * constant-time compare). Unverifiable deliveries are ALWAYS rejected (401) —
 * never processed. Settlement is idempotent (event dedupe + exclusive claim)
 * and answers 2xx fast (8 retries with exponential backoff).
 */
async function handleHighRiskPayWebhook(req: any, res: any) {
  const cfg = readHighRiskPayConfig();
  if (!cfg) return res.status(503).json({ error: "PAYMENT_UNAVAILABLE", message: "HighRiskPay is not configured" });
  const raw = await readRawBody(req);
  const candidates: string[] = [];
  if (raw) candidates.push(raw);
  if (req.body && typeof req.body === "object") {
    const s = JSON.stringify(req.body);
    if (s && !candidates.includes(s)) candidates.push(s);
  }
  const sig = String(req.headers?.["90to-signature"] || "");
  if (!sig) return res.status(401).json({ error: "BAD_SIGNATURE", message: "Missing HighRiskPay signature header" });
  const verified = candidates.some((c) => verifyHighRiskPaySignature(c, sig, cfg.webhookSecret));
  if (!verified) {
    return res.status(401).json({ error: "BAD_SIGNATURE", message: "Webhook signature verification failed" });
  }
  // signature OK — NOW parse
  const event = normalizeHighRiskPay(safeParse(raw || JSON.stringify(req.body || {})));
  // event dedupe: retried deliveries carry the same documented envelope id
  if (event.eventId) {
    const evRef = rtdb().ref(`highriskpayEvents/${event.eventId.replace(/[.$#[\]/]/g, "_").slice(0, 180)}`);
    const seen = (await evRef.get()).val();
    if (seen) return res.status(200).json({ ok: true, action: "already-processed" });
    await evRef.set({ at: Date.now() }).catch(() => {});
  }
  const result = await settleHighRiskPayEvent(event);
  return res.status(200).json({ ok: true, action: result.action });
}

/** P113 §9 — PUBLIC provider availability (informational only; availability
 *  never implies country/card/product support). Authed + 5-min cached. */
let rampexStatusCache: { at: number; data: ReturnType<typeof parseProviderStatus> | null } | null = null;
async function rampexProviderStatusAction(_uid: string, _body: any) {
  if (!rampexCheckoutEnabled()) return { ok: true, enabled: false, providers: [] };
  if (rampexStatusCache && Date.now() - rampexStatusCache.at < 5 * 60_000) {
    return { ok: true, enabled: true, providers: rampexStatusCache.data?.providers ?? [] };
  }
  const data = await fetchRampexProviderStatus();
  rampexStatusCache = { at: Date.now(), data };
  return { ok: true, enabled: true, providers: data?.providers ?? [] };
}

/** authed action wrapper: requireUser + JSON body → handler(uid, body) */
async function guardUser(req: any, res: any, run: (uid: string, body: any) => Promise<any>) {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const result = await run(user.uid, body);
  return res.status(200).json(result);
}

/**
 * P90.4 — admin-only probe of the account's DOCUMENTED checkout settings
 * (GET /settings/checkout): card_available, accepted_rails, fee_payer,
 * fees_waived. The card RAIL (standard third-party rail vs the native
 * card-to-crypto private beta at 10%+$1) is chosen on the provider dashboard
 * — the API exposes no create param and no settings-update endpoint, so this
 * probe is the verifiable evidence of which rail/fee config is live.
 */
async function paySettingsProbe(req: any, res: any): Promise<any> {
  const { HttpError } = await import("../lib/firebase");
  const { getAdminRole } = await import("../lib/platform");
  const user = await requireUser(req);
  if ((await getAdminRole(user)) !== "super_admin") {
    throw new HttpError(403, "FORBIDDEN", "Owner only");
  }
  const cfg = readPay402Config();
  if (!cfg) throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Payments not configured");
  let data: any = null;
  try {
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`settings ${r.status}`);
  } catch {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Could not read checkout settings");
  }
  return res.status(200).json({ ok: true, checkout: pickCheckoutSettings(data) });
}

export default async function handler(req: any, res: any) {
  const action = getAction(req);

  // the webhook is provider → server: no user token, signature-verified
  if (action === "pay-webhook") {
    try {
      return await handlePayWebhook(req, res);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

  // P113 — the Rampex webhook: same shape, Rampex's own signature scheme
  if (action === "rampex-webhook") {
    try {
      return await handleRampexWebhook(req, res);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

  // P130 — the HighRiskPay webhook (card/crypto deposits): same shape,
  // the official SDK's 90to-signature scheme
  if (action === "highriskpay-webhook") {
    try {
      return await handleHighRiskPayWebhook(req, res);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

  try {
    switch (action) {
      case "withdraw":
        return await withdraw(req, res);
      case "deposit":
        return await deposit(req, res);
      case "checkout":
        return await guardUser(req, res, createDepositCheckout);
      case "order-prop":
        return await guardUser(req, res, createPropOrderWallet);
      case "order-checkout":
        return await guardUser(req, res, createPropCheckout);
      case "pay-status":
        return await guardUser(req, res, listUserPayments);
      case "pay-settings":
        return await paySettingsProbe(req, res);
      // P113 — Rampex rail (OFF by default; every action re-checks the gate)
      case "rampex-checkout":
        return await guardUser(req, res, createDepositRampexCheckout);
      case "rampex-order":
        return await guardUser(req, res, createPropRampexCheckout);
      case "rampex-vip":
        // P119 (owner) — VIP via Rampex is REMOVED end-to-end: the Premium
        // page offers the Whop checkout only, and this rail now refuses so
        // the API cannot be used to bypass the UI. Prop purchases (rampex-
        // order) and wallet deposits (rampex-checkout) are untouched.
        return res.status(400).json({
          error: "RAMPEX_VIP_DISABLED",
          message: "VIP via Rampex is disabled — use the Whop checkout on the Premium page",
        });
      case "rampex-provider-status":
        return await guardUser(req, res, rampexProviderStatusAction);
      // P130 — HighRiskPay deposit rail (fails closed without
      // its env secrets; the action re-checks the gate server-side)
      case "highriskpay-checkout":
        return await guardUser(req, res, createDepositHighRiskPayCheckout);
      default:
        return res
          .status(400)
          .json({ error: "BAD_ACTION", message: "Unknown wallet action (use ?action=withdraw|deposit|checkout|order-prop|order-checkout)" });
    }
  } catch (e: any) {
    const status = e?.status || e?.statusCode || (String(e?.message || "").includes("token") ? 401 : 500);
    return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
  }
}
