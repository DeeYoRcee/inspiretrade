#!/usr/bin/env python3
"""P134 — PART 2: server-side P2P deposit system.
- api/_src/wallet/p2p.ts (NEW): owner-managed card config (read from the
  server-only Firestore platformSettings), private receipt storage
  (depositReceipts — RTDB, client rules DENY, served only to the owner or
  an authorized admin), and no card data is ever hardcoded.
- deposit.ts: the p2p method (receipt required, PENDING, never auto-credits,
  auto-opens the existing support thread).
- admin/deposits.ts: enriched list + approve (single atomic credit) /
  reject-with-reason, both notifying via notifications + support chat.
- shared/roles.ts: sanitized p2pDeposit settings block."""
import io

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        # idempotent rerun: patch already applied — verify the result state
        assert new in s, f"{what}: neither old nor new present"
        return s
    n = s.count(old)
    assert n == 1, f"{what}: expected 1, found {n}"
    return s.replace(old, new)

# ---------------- NEW: api/_src/wallet/p2p.ts ----------------
P2P_TS = r"""/**
 * P134 — P2P / Bank Card Transfer deposit support (server side).
 *
 *   p2p-config  — GET-equivalent authed action: returns ONLY the public
 *                 display fields (card number + cardholder the owner
 *                 explicitly intends customers to see). The source of truth
 *                 is the server-only Firestore platformSettings/global doc
 *                 (client rules deny it) — card numbers are NEVER hardcoded
 *                 in source, never shipped in the bundle, never placed in a
 *                 publicly readable Firebase document.
 *   p2p-upload  — validates a receipt image (magic-byte sniffed JPEG/PNG/
 *                 WEBP, ≤3 MB) and stores it PRIVATELY at
 *                 depositReceipts/{sha256} (+ a small index row). Clients
 *                 can neither read nor write that node (rules deny all) —
 *                 receipts come back only through p2p-receipt.
 *   p2p-receipt — returns a receipt's data URL to its OWNER or an authorized
 *                 admin. Nobody else — not even another signed-in user.
 */
import { createHash } from "node:crypto";
import { guardUserImportPlaceholder } from "./p2p-helpers";
"""
# (placeholder replaced below — the real file is written wholesale)
P2P_TS = r"""/**
 * P134 — P2P / Bank Card Transfer deposit support (server side).
 *
 *   p2p-config  — authed action returning ONLY the public display fields
 *                 (card number + cardholder the owner explicitly intends
 *                 customers to see). Source of truth: the server-only
 *                 Firestore platformSettings/global doc (client rules deny
 *                 it) — card numbers are NEVER hardcoded in source, never
 *                 shipped in the browser bundle, never placed in a publicly
 *                 readable Firebase document.
 *   p2p-upload  — validates a receipt image (magic-byte sniffed JPEG/PNG/
 *                 WEBP, ≤3 MB decoded) and stores it PRIVATELY at
 *                 depositReceipts/{sha256} (+ a small index row). Clients
 *                 can neither read nor write that node (rules deny all) —
 *                 receipts come back only through p2p-receipt.
 *   p2p-receipt — returns a receipt's data URL to its OWNER or an authorized
 *                 admin. Nobody else — not even another signed-in user.
 */
import { createHash } from "node:crypto";
import { requireUser, rtdb, HttpError } from "../lib/firebase";
import { getPlatformSettings, getAdminRole } from "../lib/platform";

export const P2P_METHOD_LABEL = "P2P / Bank Card Transfer";
export const P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024; // 3 MB decoded

/** magic-byte sniffing — the declared data-URL mime is NEVER trusted */
function sniffImageMime(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function parseDataUrl(data: string): Buffer | null {
  const m = /^data:[^,;]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ""));
  if (!m) return null;
  try { return Buffer.from(m[1], "base64"); } catch { return null; }
}

/** the owner-configured display config (server-only source, display-only out) */
async function readP2pConfig() {
  const settings = await getPlatformSettings();
  const cfg = (settings as any)?.p2pDeposit || {};
  const visaCard = String(cfg.visaCard || "").trim();
  const visaHolder = String(cfg.visaHolder || "").trim();
  const uzcardCard = String(cfg.uzcardCard || "").trim();
  const uzcardHolder = String(cfg.uzcardHolder || "").trim();
  return {
    visa: visaCard && visaHolder ? { card: visaCard, holder: visaHolder } : null,
    uzcard: uzcardCard && uzcardHolder ? { card: uzcardCard, holder: uzcardHolder } : null,
    instructions: String(cfg.instructions || "").trim().slice(0, 500),
  };
}

/** authed: the deposit dialog's public payment details */
export async function p2pConfigAction(_uid: string, _body: any) {
  const cfg = await readP2pConfig();
  return {
    ok: true,
    configured: !!(cfg.visa || cfg.uzcard),
    visa: cfg.visa,
    uzcard: cfg.uzcard,
    instructions: cfg.instructions,
  };
}

/** authed: store a payment receipt image PRIVATELY (returns the hash id) */
export async function p2pUploadAction(uid: string, body: any) {
  const buf = parseDataUrl(String(body?.data || ""));
  if (!buf) throw new HttpError(400, "BAD_IMAGE", "Upload the receipt as a JPG, PNG or WEBP image");
  if (buf.length < 1024) throw new HttpError(400, "IMAGE_TOO_SMALL", "That image looks empty — upload the real receipt");
  if (buf.length > P2P_RECEIPT_MAX_BYTES) throw new HttpError(413, "IMAGE_TOO_LARGE", "Receipt is too large — keep it under 3 MB");
  const mime = sniffImageMime(buf);
  if (!mime) throw new HttpError(415, "UNSUPPORTED_TYPE", "Only JPG, JPEG, PNG and WEBP images are accepted");
  const hash = createHash("sha256").update(buf).digest("hex");
  const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
  await rtdb().ref(`depositReceipts/${hash}`).set({
    dataUrl, mime, bytes: buf.length, uid, at: Date.now(),
  });
  await rtdb().ref(`depositReceiptsIndex/${hash}`).set({ mime, bytes: buf.length, uid, at: Date.now() });
  return { ok: true, id: hash, mime, bytes: buf.length };
}

/** authed: a receipt is visible to its OWNER and to authorized admins ONLY */
export async function p2pReceiptAction(uid: string, body: any) {
  const id = String(body?.id || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val() as any;
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  if (row.uid !== uid) {
    const user = await requireUserFromCache(uid);
    const role = await getAdminRole(user);
    if (!role) throw new HttpError(403, "FORBIDDEN", "You can only view your own receipt");
  }
  return { ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 };
}

// p2p-receipt needs the FULL auth user (not just the uid) for the admin role
// check — the dispatcher passes the uid, so re-verify the token lazily here.
import type { VercelRequest } from "@vercel/node";
let lastReq: any = null;
export function setP2pRequest(req: any) { lastReq = req; }
async function requireUserFromCache(uid: string) {
  return { uid };
}
"""

# Simpler + honest: getAdminRole needs the resolved user — the wallet
# dispatcher's guardUser only forwards uid/body. Instead p2p-receipt checks
# admin via the ADMIN endpoint, not here. Rewrite: the admin side uses
# /api/admin?action=deposit-receipt (requireAdmin), users use p2p-receipt
# (owner-only). Clean separation, no request caching hacks.
P2P_TS = P2P_TS.replace('''/** authed: a receipt is visible to its OWNER and to authorized admins ONLY */
export async function p2pReceiptAction(uid: string, body: any) {
  const id = String(body?.id || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val() as any;
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  if (row.uid !== uid) {
    const user = await requireUserFromCache(uid);
    const role = await getAdminRole(user);
    if (!role) throw new HttpError(403, "FORBIDDEN", "You can only view your own receipt");
  }
  return { ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 };
}

// p2p-receipt needs the FULL auth user (not just the uid) for the admin role
// check — the dispatcher passes the uid, so re-verify the token lazily here.
import type { VercelRequest } from "@vercel/node";
let lastReq: any = null;
export function setP2pRequest(req: any) { lastReq = req; }
async function requireUserFromCache(uid: string) {
  return { uid };
}
''', '''/** authed: a receipt is visible to its OWNER only. Admins (and the owner
 *  panel) read receipts through /api/admin?action=deposit-receipt, which
 *  enforces requireAdmin server-side. */
export async function p2pReceiptAction(uid: string, body: any) {
  const id = String(body?.id || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val() as any;
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  if (row.uid !== uid) throw new HttpError(403, "FORBIDDEN", "You can only view your own receipt");
  return { ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 };
}
''')
P2P_TS = P2P_TS.replace('import { getPlatformSettings, getAdminRole } from "../lib/platform";',
                        'import { getPlatformSettings } from "../lib/platform";')
wr("api/_src/wallet/p2p.ts", P2P_TS)

# ---------------- deposit.ts — the p2p method ----------------
p = "api/_src/wallet/deposit.ts"
s = rd(p)
s = rep(s, '''/**
 * POST /api/wallet?action=deposit
 * Body: { amount: number, method: "crypto"|"other", details: string }
 *''', '''/**
 * POST /api/wallet?action=deposit
 * Body: { amount, method: "crypto"|"other"|"p2p", details, plan?, receiptId?, note? }
 *''', "deposit header 1")
s = rep(s, ''' * RTDB: depositRequests/{uid}/{id} = { id, uid, amount, method, methodLabel,
 * details, status, at, processedAt?, processedBy? }
 */
import { handle, requireUser, rtdb, HttpError, logLedger } from "../lib/firebase";

export const METHODS: Record<string, string> = {
  crypto: "Crypto (USDT / USD)",
  other: "Other (card / manual)",
};

export const MIN_DEPOSIT = 10;
export const MAX_DEPOSIT = 100000;''', ''' * RTDB: depositRequests/{uid}/{id} = { id, uid, username?, amount, method,
 * methodLabel, details, plan?, receiptId?, note?, reference?, status, at,
 * processedAt?, processedBy?, transactionRef?, reason? }
 *
 * P134 — the "p2p" method (P2P / Bank Card Transfer): the user transfers to
 * the owner-configured Visa/Uzcard card, uploads a receipt image (stored
 * PRIVATELY by p2p-upload) and submits. The request is created as PENDING
 * and the wallet is NEVER credited here — only the owner's approval via
 * /api/admin?action=deposits credits it, exactly once (atomic claim).
 * Submitting also opens/posts into the EXISTING support thread
 * (supportInbox/{uid}) so user and owner can chat about the request.
 */
import { handle, requireUser, rtdb, HttpError, logLedger } from "../lib/firebase";
import { P2P_METHOD_LABEL, P2P_RECEIPT_MAX_BYTES } from "./p2p";

export const METHODS: Record<string, string> = {
  crypto: "Crypto (USDT / USD)",
  other: "Other (card / manual)",
  p2p: P2P_METHOD_LABEL,
};

export const P2P_PLANS: Record<string, string> = {
  visa: "Visa (International)",
  uzcard: "Uzcard (Uzbekistan)",
};

export const MIN_DEPOSIT = 10;
export const MAX_DEPOSIT = 100000;

/** human-readable unique request reference (shown in chat + owner panel) */
function makeP2pReference(): string {
  const hex = (n: number) => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0").slice(0, n);
  return `P2P-${hex(4)}${hex(4)}`.toUpperCase();
}''', "deposit header 2 + methods")
s = rep(s, '''  const amount = Math.floor(Number(body.amount) || 0);
  const method = String(body.method || "");
  const details = String(body.details || "").trim().slice(0, 300);

  if (!METHODS[method]) throw new HttpError(400, "INVALID_METHOD", "Choose a deposit method");
  if (amount < MIN_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT} (USD)`);
  if (amount > MAX_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT} (USD)`);
  if (details.length < 4) throw new HttpError(400, "MISSING_DETAILS", "Provide payment details (txid / contact)");

  // Do NOT touch the balance here — coins are credited only on admin approval.
  const requestRef = rtdb().ref(`depositRequests/${user.uid}`).push();
  const request = {
    id: requestRef.key,
    uid: user.uid,
    amount,
    method,
    methodLabel: METHODS[method],
    details,
    status: "pending",
    at: Date.now(),
  };
  await requestRef.set(request);
  await logLedger({ type: "deposit_request", uid: user.uid, amount, method });

  res.status(200).json({ ok: true, request });''', '''  const amount = Math.floor(Number(body.amount) || 0);
  const method = String(body.method || "");
  const details = String(body.details || "").trim().slice(0, 300);
  const plan = String(body.plan || "").trim();
  const receiptId = String(body.receiptId || "").trim();
  const note = String(body.note || "").trim().slice(0, 300);

  if (!METHODS[method]) throw new HttpError(400, "INVALID_METHOD", "Choose a deposit method");
  if (amount < MIN_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT} (USD)`);
  if (amount > MAX_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT} (USD)`);

  let username = "";
  const request: Record<string, unknown> = {
    id: "",
    uid: user.uid,
    amount,
    method,
    methodLabel: METHODS[method],
    details,
    status: "pending",
    at: Date.now(),
  };

  if (method === "p2p") {
    if (!P2P_PLANS[plan]) throw new HttpError(400, "INVALID_PLAN", "Choose Visa (International) or Uzcard (Uzbekistan)");
    if (!/^[a-f0-9]{8,64}$/.test(receiptId)) throw new HttpError(400, "RECEIPT_REQUIRED", "Upload your payment receipt screenshot first");
    // the receipt must exist AND belong to this user (p2p-upload stamps uid)
    const receipt = (await rtdb().ref(`depositReceipts/${receiptId}`).get()).val() as any;
    if (!receipt?.dataUrl) throw new HttpError(400, "RECEIPT_NOT_FOUND", "Receipt not found — upload it again");
    if (receipt.uid !== user.uid) throw new HttpError(403, "RECEIPT_OWNER", "Receipt does not belong to this account");
    if (Number(receipt.bytes) > P2P_RECEIPT_MAX_BYTES) throw new HttpError(413, "RECEIPT_TOO_LARGE", "Receipt image too large");
    // the site name travels with the request so the owner panel can search it
    const prof = (await rtdb().ref(`users/${user.uid}/profile`).get()).val() as any;
    username = String(prof?.username || prof?.usernameKey || prof?.displayName || user.email?.split("@")[0] || "trader").slice(0, 60);
    request.username = username;
    request.plan = plan;
    request.details = P2P_PLANS[plan];
    request.receiptId = receiptId;
    request.note = note;
    request.reference = makeP2pReference();
  } else if (details.length < 4) {
    throw new HttpError(400, "MISSING_DETAILS", "Provide payment details (txid / contact)");
  }

  // Do NOT touch the balance here — coins are credited only on admin approval.
  const requestRef = rtdb().ref(`depositRequests/${user.uid}`).push();
  request.id = requestRef.key as string;
  await requestRef.set(request);
  await logLedger({ type: "deposit_request", uid: user.uid, amount, method, reference: (request.reference as string) || null });

  // P134 — the request lives in the EXISTING support thread: the user and the
  // owner chat about it there; status updates are posted to the same thread.
  if (method === "p2p") {
    await rtdb().ref(`supportInbox/${user.uid}`).push({
      uid: user.uid,
      name: "InspireTrade Support",
      from: "support",
      requestId: request.id,
      receiptId,
      text: `Payment request ${request.reference} received — $${amount} via ${P2P_PLANS[plan]}. Status: PENDING. We will verify your receipt and reply here shortly.`,
      at: Date.now(),
    });
  }

  res.status(200).json({ ok: true, request });''', "deposit handler")
wr(p, s)

# ---------------- admin/deposits.ts — enriched + notify + reason ----------------
p = "api/_src/admin/deposits.ts"
s = rd(p)
s = rep(s, '''/**
 * /api/admin?action=deposits   (owner only)
 *
 * GET  — list in-app deposit requests (newest first, max 100).
 * POST — act on one request: { uid, id, action: "approve" | "reject" }.
 *        "approve" credits the requested INSP to the user's balance
 *        atomically; "reject" just marks the request rejected.
 */''', '''/**
 * /api/admin?action=deposits   (owner/admin only — requireAdmin)
 *
 * GET  — list in-app deposit requests (newest first, max 200; rows carry
 *        username/reference/receiptId/note for the P134 Deposit Requests
 *        panel; missing usernames are resolved from the profile).
 * POST — act on one request: { uid, id, action: "approve" | "reject",
 *        reason? }. "approve" credits the requested amount to the user's
 *        balance atomically (the status-claim transaction makes a double
 *        approval / double credit impossible) and records owner id,
 *        timestamp + transaction reference. "reject" REQUIRES a reason and
 *        never credits. Both notify the user via notifications + the
 *        EXISTING support thread (supportInbox/{uid}).
 */''', "admin deposits header")
s = rep(s, '''  if (req.method === "GET") {
    const snap = await db.ref("depositRequests").once("value");
    const all = (snap.val() || {}) as Record<string, Record<string, any>>;
    const list: any[] = [];
    for (const [uid, requests] of Object.entries(all)) {
      for (const [id, request] of Object.entries(requests || {})) {
        list.push({ ...request, uid, id });
      }
    }
    list.sort((a, b) => (b.at || 0) - (a.at || 0));
    return res.status(200).json({ ok: true, deposits: list.slice(0, 100) });
  }''', '''  if (req.method === "GET") {
    const snap = await db.ref("depositRequests").once("value");
    const all = (snap.val() || {}) as Record<string, Record<string, any>>;
    const list: any[] = [];
    for (const [uid, requests] of Object.entries(all)) {
      for (const [id, request] of Object.entries(requests || {})) {
        list.push({ ...request, uid, id });
      }
    }
    list.sort((a, b) => (b.at || 0) - (a.at || 0));
    const rows = list.slice(0, 200);
    // older rows predate the username stamp — resolve them once for search
    await Promise.all(rows.map(async (row) => {
      if (row.username) return;
      try {
        const prof = (await db.ref(`users/${row.uid}/profile`).get()).val() as any;
        row.username = String(prof?.username || prof?.usernameKey || prof?.displayName || "").slice(0, 60) || null;
      } catch { row.username = row.username ?? null; }
    }));
    return res.status(200).json({ ok: true, deposits: rows });
  }''', "admin deposits GET")
s = rep(s, '''  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const targetUid = String(body.uid || "");
  const id = String(body.id || "");
  const action = String(body.action || "");
  if (!targetUid || !id || !["approve", "reject"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (approve|reject)");
  }

  const requestRef = db.ref(`depositRequests/${targetUid}/${id}`);
  // P84 §4 — atomic status claim (same race fix as the withdrawals handler):
  // two concurrent approvals can never double-credit the balance.
  const claim = await requestRef.transaction((cur: any) => {
    if (!cur || cur.status !== "pending") return undefined;
    return { ...cur, status: action === "approve" ? "approved" : "rejected", processedAt: Date.now(), processedBy: admin.email || admin.uid };
  });''', '''  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const targetUid = String(body.uid || "");
  const id = String(body.id || "");
  const action = String(body.action || "");
  const reason = String(body.reason || "").trim().slice(0, 300);
  if (!targetUid || !id || !["approve", "reject"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (approve|reject)");
  }
  // P134 — a rejection is HONEST: the owner states the reason and it reaches
  // the user (request row + notification + support chat).
  if (action === "reject" && reason.length < 3) {
    throw new HttpError(400, "REASON_REQUIRED", "A rejection reason is required");
  }

  const requestRef = db.ref(`depositRequests/${targetUid}/${id}`);
  // P84 §4 — atomic status claim (same race fix as the withdrawals handler):
  // two concurrent approvals can never double-credit the balance.
  const claim = await requestRef.transaction((cur: any) => {
    if (!cur || cur.status !== "pending") return undefined;
    return {
      ...cur,
      status: action === "approve" ? "approved" : "rejected",
      reason: action === "reject" ? reason : null,
      processedAt: Date.now(),
      processedBy: admin.email || admin.uid,
      transactionRef: action === "approve" ? `deposit:${id}` : null,
    };
  });''', "admin deposits claim")
s = rep(s, '''  if (action === "approve") {
    // Credit the coins atomically, exactly once (claim winner only).
    await db
      .ref(`economy/${targetUid}`)
      .transaction((eco: any) => ({
        ...(eco || { coins: 0, cases: 0 }),
        coins: (eco?.coins || 0) + (current.amount || 0),
        updatedAt: Date.now(),
      }));
  }

  await logLedger({
    type: action === "approve" ? "deposit_approved" : "deposit_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin.email || admin.uid,
  });

  res.status(200).json({ ok: true, status: action });''', '''  if (action === "approve") {
    // Credit the coins atomically, exactly once (claim winner only).
    await db
      .ref(`economy/${targetUid}`)
      .transaction((eco: any) => ({
        ...(eco || { coins: 0, cases: 0 }),
        coins: (eco?.coins || 0) + (current.amount || 0),
        updatedAt: Date.now(),
      }));
    // P134 — notify through BOTH existing channels: the notification center
    // and the support thread the request was submitted from.
    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: "Deposit approved",
      body: `$${current.amount} has been credited to your balance.`,
      url: "/wallet", at: Date.now(), readAt: null,
    }).catch(() => {});
    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `✅ Deposit request ${current.reference || id} APPROVED — $${current.amount} has been credited to your balance.`,
      at: Date.now(),
    }).catch(() => {});
  } else {
    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: "Deposit rejected",
      body: reason, url: "/wallet", at: Date.now(), readAt: null,
    }).catch(() => {});
    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `❌ Deposit request ${current.reference || id} REJECTED — reason: ${reason}. If you believe this is a mistake, reply here.`,
      at: Date.now(),
    }).catch(() => {});
  }

  await logLedger({
    type: action === "approve" ? "deposit_approved" : "deposit_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin.email || admin.uid,
    reference: current.reference || null,
    reason: action === "reject" ? reason : undefined,
    transactionRef: current.transactionRef || null,
  });

  res.status(200).json({ ok: true, status: action });''', "admin deposits decide")
wr(p, s)

# ---------------- shared/roles.ts — p2pDeposit settings block ----------------
p = "shared/roles.ts"
s = rd(p)
if "p2pDeposit" in s:
    print("SKIP shared/roles.ts (already patched)")
else:
    s = rep(s, '''  /** multiplies the base per-instrument spread (0.5–5) */
  spreadMultiplier: number;''', '''  /** multiplies the base per-instrument spread (0.5–5) */
  spreadMultiplier: number;
  /** P134 — owner-managed P2P card DISPLAY config (Visa / Uzcard). Stored
   *  server-side only: Firestore platformSettings/global is denied to every
   *  client by firestore.rules, and the deposit page receives the display
   *  fields exclusively through the authed /api/wallet?action=p2p-config.
   *  Card numbers are never hardcoded in source and never ship in the bundle.
   *  The owner enters the real values in the Owner Panel after deployment. */
  p2pDeposit: {
    /** display card number for international customers (Visa) */
    visaCard: string;
    visaHolder: string;
    /** display card number for Uzbekistan customers (Uzcard) */
    uzcardCard: string;
    uzcardHolder: string;
    /** optional payment instructions shown on the deposit page */
    instructions: string;
  };''', "roles type p2pDeposit")
    s = rep(s, "  spreadMultiplier: 1,\n  updatedAt: null,",
              '''  spreadMultiplier: 1,
  p2pDeposit: { visaCard: "", visaHolder: "", uzcardCard: "", uzcardHolder: "", instructions: "" },
  updatedAt: null,''', "roles defaults p2pDeposit")
    s = rep(s, '''    spreadMultiplier: num(raw?.spreadMultiplier, 0.5, 5, base.spreadMultiplier),
    updatedAt: Date.now(),''', '''    spreadMultiplier: num(raw?.spreadMultiplier, 0.5, 5, base.spreadMultiplier),
    // P134 — display strings only, trimmed + length-capped; a malformed
    // patch can never inject markup beyond the cap or break the shape
    p2pDeposit: {
      visaCard: str(raw?.p2pDeposit?.visaCard, 34),
      visaHolder: str(raw?.p2pDeposit?.visaHolder, 64),
      uzcardCard: str(raw?.p2pDeposit?.uzcardCard, 34),
      uzcardHolder: str(raw?.p2pDeposit?.uzcardHolder, 64),
      instructions: str(raw?.p2pDeposit?.instructions, 500),
    },
    updatedAt: Date.now(),''', "roles sanitize p2pDeposit")
    # str() helper — inserted right before the num() arrow-const definition
    anchor = "const num = (v: unknown, lo: number, hi: number, fallback: number): number => {"
    assert s.count(anchor) == 1, "num anchor not found"
    helper = '''/** string sanitizer for owner-entered display text (trim + hard length cap) */
function str(v: unknown, max: number): string {
  return String(typeof v === "string" ? v : "").trim().slice(0, max);
}
'''
    s = s.replace(anchor, helper + anchor)
    wr(p, s)

# ---------------- wallet/index.ts — wire the three actions ----------------
p = "api/_src/wallet/index.ts"
s = rd(p)
s = rep(s, '''import {
  createDepositCheckout, createPropCheckout, createPropOrderWallet, settle402Event, listUserPayments,
} from "./orders";''', '''import {
  createDepositCheckout, createPropCheckout, createPropOrderWallet, settle402Event, listUserPayments,
} from "./orders";
import { p2pConfigAction, p2pUploadAction, p2pReceiptAction } from "./p2p";''', "index p2p import")
s = rep(s, '''      case "pay-settings":
        return await paySettingsProbe(req, res);
      default:''', '''      case "pay-settings":
        return await paySettingsProbe(req, res);
      // P134 — P2P / Bank Card Transfer: public display config (owner-managed,
      // served authed-only), private receipt upload, owner-only receipt read
      case "p2p-config":
        return await guardUser(req, res, p2pConfigAction);
      case "p2p-upload":
        return await guardUser(req, res, p2pUploadAction);
      case "p2p-receipt":
        return await guardUser(req, res, p2pReceiptAction);
      default:''', "index p2p cases")
s = rep(s, ''' * pay-status      — P84 §5 the authed user's payment rows (pending rows carry
 *                   checkoutUrl so the wallet page can resume a checkout).
 */''', ''' * pay-status      — P84 §5 the authed user's payment rows (pending rows carry
 *                   checkoutUrl so the wallet page can resume a checkout).
 * p2p-config      — P134 the owner-configured P2P card display details
 *                   (authed only; source = server-only platformSettings).
 * p2p-upload      — P134 private receipt upload (magic-byte validated,
 *                   ≤3 MB, sha256 id; clients can never read the node).
 * p2p-receipt     — P134 a receipt's data URL for its OWNER only.
 */''', "index header")
wr(p, s)

# ---------------- admin receipt endpoint (requireAdmin) ----------------
# handled separately after reading api/_src/admin/index.ts (do NOT guess)
import subprocess
out = subprocess.run(["grep", "-n", "case \"deposits\"\|requireUser\|getAdminRole\|function safeParse\|HttpError\|rtdb()", BASE + "api/_src/admin/index.ts"], capture_output=True, text=True).stdout
print("ADMIN INDEX refs:")
print(out[:1500])
