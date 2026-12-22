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
 * p2p-config      — P134 the owner-configured P2P card display details
 *                   (authed only; source = server-only platformSettings).
 * p2p-upload      — P134 private receipt upload (magic-byte validated,
 *                   ≤3 MB, sha256 id; clients can never read the node).
 * p2p-receipt     — P134 a receipt's data URL for its OWNER only.
 * p2p-prop        — P135 prop challenge purchase request via P2P credit
 *                   card transfer (server-priced, receipt required, PENDING
 *                   until the owner approves; the account is created then).
 */
import withdraw from "./withdraw";
import deposit from "./deposit";
import {
  createDepositCheckout, createPropCheckout, createPropOrderWallet, settle402Event, listUserPayments, createDodoDepositCheckout, createDodoPropCheckout, propPromoPrice } from "./orders";
import { readDodoConfig, normalizeDodoEvent, dodoConfigured } from "./dodo-core";
import { p2pConfigAction, p2pUploadAction, p2pReceiptAction, p2pPropSubmitAction } from "./p2p";
import { payoutStatsAction } from "./payout-stats";
import { readPay402Config, verifyWebhookSignature, normalizeWebhookEvent, pickCheckoutSettings } from "./pay402-core";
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
 * P192 R12 — verified Dodo Payments webhook delivery. Standard Webhooks
 * signature (headers webhook-id/webhook-timestamp/webhook-signature against
 * DODO_PAYMENTS_WEBHOOK_KEY, RAW body required); event-id dedupe marker; the
 * settlement reuses settle402Event (reference lookup, USD + amount guards,
 * exclusive claim, exactly-once credit / challenge fulfillment).
 */
async function handleDodoWebhook(req: any, res: any) {
  const cfg = readDodoConfig();
  if (!cfg) return res.status(503).json({ error: "PAYMENT_UNAVAILABLE", message: "Payment provider is not configured" });
  const raw = await readRawBody(req);
  const webhookId = String(req.headers?.["webhook-id"] || "");
  const webhookTs = String(req.headers?.["webhook-timestamp"] || "");
  const sigHeader = String(req.headers?.["webhook-signature"] || "");
  const verified = verifyWebhookSignature(raw || "", sigHeader, cfg.webhookSecret, webhookId, webhookTs);
  if (!verified) {
    return res.status(401).json({ error: "BAD_SIGNATURE", message: "Webhook signature verification failed" });
  }
  const event = normalizeDodoEvent(safeParse(raw || "{}"));
  // event-id dedupe — same retry-window pattern as the 402pay deliveries;
  // the provider prefix keeps the marker families separate
  if (event.eventId) {
    const evRef = rtdb().ref(`payEvents/dodo_${event.eventId}`);
    const seen = (await evRef.get()).val();
    if (seen) return res.status(200).json({ ok: true, action: "already-processed" });
    await evRef.set({ at: Date.now() }).catch(() => {});
  }
  const result = await settle402Event(event);
  return res.status(200).json({ ok: true, action: result.action });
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

  // P148 — the public LIVE PAYOUT COUNTER aggregate: no auth, aggregates
  // only (see ./payout-stats.ts) — served here because Vercel Hobby is at
  // its 12-function cap (also reachable as /api/payout-stats via rewrite).
  if (action === "payout-stats") {
    try {
      return await payoutStatsAction(req, res);
    } catch (e: any) {
      console.log("[wallet.payout-stats] stage=error", JSON.stringify({ message: String(e?.message || e).slice(0, 200) }));
      return res.status(503).json({ error: "STATS_UNAVAILABLE", message: "Payout statistics are temporarily unavailable" });
    }
  }

  // the webhook is provider → server: no user token, signature-verified
  if (action === "pay-webhook") {
    try {
      return await handlePayWebhook(req, res);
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
        // P192 R12 — the CARD rail is Dodo Payments and is the DEFAULT; the
        // 402pay rail stays fully functional behind the explicit payWith.
        return await guardUser(req, res, (uid: string, body: any) =>
          String(body?.payWith || "card") === "card"
            ? createDodoDepositCheckout(uid, body)
            : createDepositCheckout(uid, body));
      case "order-prop":
        return await guardUser(req, res, createPropOrderWallet);
      // P221 — partner promo preview for the prop purchase dialog
      case "promo-price":
        return await guardUser(req, res, propPromoPrice);
      case "order-checkout":
        return await guardUser(req, res, (uid: string, body: any) =>
          String(body?.payWith || "card") === "card"
            ? createDodoPropCheckout(uid, body)
            : createPropCheckout(uid, body));
      case "dodo-webhook":
        // P192 R12 — Dodo Payments webhook (rewritten from
        // /api/webhooks/dodo onto this function by vercel.json)
        return await handleDodoWebhook(req, res);
      case "pay-status":
        return await guardUser(req, res, listUserPayments);
      case "pay-settings":
        return await paySettingsProbe(req, res);
      // P134 — P2P Credit Card Transfer: public display config (owner-managed,
      // served authed-only; P136 adds the display-only USD→UZS rate + geo),
      // private receipt upload, owner-only receipt read
      case "p2p-config":
        // P136 — forward Vercel's edge geo header so the client can show the
        // UZS equivalent to Uzbekistan visitors (display-only, USD untouched)
        return await guardUser(req, res, (uid: string, body: any) =>
          p2pConfigAction(uid, body, String((req.headers as any)["x-vercel-ip-country"] || "")));
      case "p2p-upload":
        return await guardUser(req, res, p2pUploadAction);
      case "p2p-receipt":
        return await guardUser(req, res, p2pReceiptAction);
      case "p2p-prop":
        // P135 — prop challenge purchase via P2P credit card transfer
        return await guardUser(req, res, p2pPropSubmitAction);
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
