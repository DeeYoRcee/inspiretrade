/**
 * /api/whop?action=plans|checkout|verify
 *
 * Single Whop premium serverless function (Vercel Hobby = max 12 functions).
 *
 *   ?action=plans    GET  — static plan catalog
 *   ?action=checkout POST { planKey, firebaseUid } — create checkout session
 *   ?action=verify   POST (Bearer ID token) — verify + sync premium entitlement
 *   ?action=webhook  POST (Whop servers, HMAC-signed) — P45 §4 lifecycle events
 */
import Whop from "@whop/sdk";
import checkout from "./checkout";
import verify from "./verify";
import webhook from "./webhook";
// P184 R2 (owner) — buy premium with the site balance (no Whop, no 402 wall)
import balanceSubscribe from "./balance-buy";
import { requireUser } from "../lib/firebase";
import { PUBLIC_PLANS } from "./plans";
import { createTraderPassCheckout } from "../rewards/trader-pass";

// P45 §1/§2 — official plans only (Monthly $4.99 / Yearly $49.99); lifetime
// is no longer a public plan.
const PLANS = PUBLIC_PLANS.map((p) => ({ key: p.key, id: p.id, price: p.price, label: p.label, period: p.period, checkoutUrl: p.checkoutUrl }));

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
  return String(body?.action || "");
}

export default async function handler(req: any, res: any) {
  const action = getAction(req);
  switch (action) {
    case "plans":
      return res.status(200).json(PLANS);
    case "checkout":
      return checkout(req, res);
    case "verify":
      return verify(req, res);
    case "webhook":
      return webhook(req, res);
    case "balance-subscribe":
      // authenticated like verify: the entitlement is written for the CALLER.
      // The auth/purchase errors are HttpErrors — answer them as JSON, never
      // as an unhandled function crash (the anon probe must see 401, not 500).
      try {
        const user = await requireUser(req);
        return await balanceSubscribe(req, res, user);
      } catch (e: any) {
        const status = Number(e?.status) || 500;
        if (status >= 500) console.error("[whop] balance-subscribe failed:", e?.message);
        return res.status(status).json({ error: e?.code || "SERVER_ERROR", message: e?.message || "unexpected" });
      }
    case "trader-pass-checkout":
      try {
        const user = await requireUser(req);
        const apiKey = process.env.WHOP_API_KEY;
        if (!apiKey) return res.status(503).json({ error: "PASS_PAYMENT_NOT_CONFIGURED", message: "Whop is not configured for Trader Pass checkout" });
        const whop = new Whop({ apiKey });
        const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
        const result = await createTraderPassCheckout(whop, user.uid, String(body?.seasonId || ""));
        return res.status(200).json(result);
      } catch (e: any) {
        const status = Number(e?.status) || 500;
        if (status >= 500) console.error("[whop] trader-pass-checkout failed:", e?.message);
        return res.status(status).json({ error: e?.code || "SERVER_ERROR", message: e?.message || "unexpected" });
      }
    default:
      return res
        .status(400)
        .json({ error: "BAD_ACTION", message: "Unknown Whop action" });
  }
}
