/**
 * /api/admin?action=payouts   (owner only)
 *
 * PHASE 96 — the owner-side payout queue. The user-facing payout request
 * flow (P91/P93/P95) stores rows under users/{uid}/accounts/{aid}/payouts;
 * until now there was NO owner surface for them.
 *
 * GET    — list every open payout (pending | approved) across all users,
 *          newest first, max 100, with the trader's email/name resolved.
 * POST   — act on one payout: { uid, aid, payoutId, action, note? }.
 *          "approve" → transitionPayout to paid, credit the EXACT requested
 *          amount to the user's site balance (economy coins, USD-pegged —
 *          the same balance that pays for challenges), burn the account when
 *          it was purchased with Burn-after-payout, send the automatic
 *          approval email and drop a site notification.
 *          "reject"  → transitionPayout to rejected (reservation released),
 *          email + notification.
 *
 * Idempotency: the status flip happens in a Firestore transaction — two
 * concurrent approvals can never double-credit the balance (the loser gets
 * 409 ALREADY_PROCESSED, the same race pattern as admin deposits).
 */
import { handle, requireAdmin, rtdb, HttpError, logLedger, indexReadyError } from "../lib/firebase";
import { firestore } from "../lib/firebase";
import { transitionPayout, canTransition, payoutCertRecord, type PayoutDoc, type PayoutAccount } from "../../../shared/prop-payout-core";
import { sendPayoutEmail } from "../lib/mail";

// P142 — payouts GET TTL cache: the owner panel used to re-run BOTH
// collection-group queries (≤200 docs) plus ≤100 profile reads on EVERY
// panel mount — a large slice of the daily Firestore quota. A 45s cache
// collapses repeat loads; ?fresh=1 (manual refresh) bypasses it; every
// POST action invalidates it, so the operator always sees the true queue.
const PAYOUTS_TTL_MS = 45_000;
let payoutsCache: { at: number; payload: any } | null = null;

const kindLabel = (k: string | null | undefined) =>
  k === "instant" ? "Instant" : k === "1step" ? "1-Step" : k === "2step" ? "2-Step" : "Custom";

/**
 * P179 — the payout → site-balance CREDIT, exactly once and RESUMABLE.
 * The old credit was a bare economy transaction: if the function died after
 * the Firestore status claim (payout already `paid`) but before the credit,
 * every retry hit 409 ALREADY_PROCESSED and the trader's money sat stranded
 * in a paid row with no resume path. Now the coins and the
 * payoutCredits/{payoutId} stamp land in the SAME economy transaction (they
 * share one node), so a replay is a no-op and a crashed settlement can be
 * finished by re-invoking the approve action (see the resume branch below).
 */
async function creditPayoutOnce(db: any, uid: string, payoutId: string, amountUsd: number): Promise<boolean> {
  const tx = await db.ref(`economy/${uid}`).transaction((eco: any) => {
    const e = { ...(eco || { coins: 0, cases: 0 }) };
    if (e.payoutCredits?.[payoutId]) return e; // exactly once — stamp present
    e.coins = Math.round(((Number(e.coins) || 0) + amountUsd) * 100) / 100;
    e.payoutCredits = { ...(e.payoutCredits || {}), [payoutId]: { amountUsd, at: Date.now() } };
    e.updatedAt = Date.now();
    return e;
  });
  const after = tx?.snapshot?.val?.() || null;
  return !!(tx.committed && after?.payoutCredits?.[payoutId]);
}

export default handle(async (req, res) => {
  const admin = await requireAdmin(req);
  const db = rtdb();
  const fdb = firestore();

  if (req.method === "GET") {
    const fresh = new URL(req.url || "/", "http://localhost").searchParams.get("fresh") === "1";
    if (!fresh && payoutsCache && Date.now() - payoutsCache.at < PAYOUTS_TTL_MS) {
      return res.status(200).json(payoutsCache.payload);
    }
    // two automatic single-field indexes — no composite index needed
    // (P98.6: a missing/building COLLECTION_GROUP index is a clean 503, not a ledgered 500)
    const [pend, appr, paid] = await Promise.all([
      fdb.collectionGroup("payouts").where("status", "==", "pending").limit(100).get(),
      fdb.collectionGroup("payouts").where("status", "==", "approved").limit(100).get(),
      fdb.collectionGroup("payouts").where("status", "==", "paid").limit(60).get(),
    ]).catch((e) => {
      throw indexReadyError(e);
    });
    const rows: any[] = [];
    const seenUid = new Set<string>();
    const profiles: Record<string, { email: string | null; name: string | null; nickname: string | null }> = {};
    for (const d of [...pend.docs, ...appr.docs, ...paid.docs]) {
      const v = d.data() as any;
      const row = { payoutId: d.id, ...v };
      rows.push(row);
      if (v.uid && !seenUid.has(v.uid)) seenUid.add(v.uid);
    }
    await Promise.all([...seenUid].map(async (uid) => {
      try {
        const u = await fdb.collection("users").doc(uid).get();
        profiles[uid] = { email: u.get("email") || null, name: u.get("displayName") || null, nickname: null };
      } catch { profiles[uid] = { email: null, name: null, nickname: null }; }
    }));
    // P197 (owner) — the queue must show the trader's NICKNAME (the chosen
    // handle, users/{uid}/profile/username) instead of a bare "Trader"
    // fallback: some accounts carry no Firestore displayName at all.
    await Promise.all([...seenUid].map(async (uid) => {
      try {
        const p = await db.ref(`users/${uid}/profile/username`).get();
        const nick = typeof p.val() === "string" ? p.val() : "";
        if (nick) profiles[uid].nickname = nick;
      } catch { /* nickname is best-effort */ }
    }));
    // P192 R10 (owner) — the CEO sees the ISSUED CERTIFICATE on settled rows:
    // the payout certificate mirror (written at approval) rides along with
    // every paid/approved payout in the list.
    await Promise.all(rows.map(async (row) => {
      if (row.status !== "paid" && row.status !== "approved") return;
      try {
        const cert = await fdb.collection("payoutCertificates").doc(row.uid).collection("certs").doc(row.payoutId).get();
        if (cert.exists) row.certificate = cert.data();
      } catch { /* certificate view is best-effort */ }
    }));
    rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const payload = { ok: true, asOf: Date.now(), payouts: rows.slice(0, 160).map((r) => ({ ...r, trader: profiles[r.uid] || null })) };
    payoutsCache = { at: Date.now(), payload };
    return res.status(200).json(payload);
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const uid = String(body.uid || "");
  const aid = String(body.aid || "");
  const payoutId = String(body.payoutId || "");
  const action = String(body.action || "");
  const note = body.note ? String(body.note).slice(0, 300) : null;
  if (!uid || !aid || !payoutId || !["approve", "reject"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, aid, payoutId and action (approve|reject)");
  }

  const payoutRef = fdb.collection("users").doc(uid).collection("accounts").doc(aid).collection("payouts").doc(payoutId);
  const accRef = fdb.collection("users").doc(uid).collection("accounts").doc(aid);

  // ---- atomic status claim ------------------------------------------------
  // P179 — the claim is wrapped so an approve that hits ALREADY_PROCESSED can
  // RESUME a crashed settlement: if the row is already "paid" but the
  // economy credit stamp is missing (the old crash window), the credit is
  // finished now instead of stranding the payout at 409 forever.
  let claim: any;
  try {
    claim = await fdb.runTransaction(async (tx: any) => {
    const snap = await tx.get(payoutRef);
    if (!snap.exists) throw new HttpError(404, "NO_PAYOUT", "Payout not found");
    const payout = { id: payoutId, ...(snap.data() as Omit<PayoutDoc, "id">) } as PayoutDoc;
    const to = action === "approve" ? "paid" : "rejected";
    if (payout.status === to) throw new HttpError(409, "ALREADY_PROCESSED", `Already ${to}`);
    if (!canTransition(payout.status, to as any)) {
      throw new HttpError(409, "BAD_TRANSITION", `Cannot go ${payout.status} → ${to}`);
    }
    if (action === "approve") {
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
      const acc = accSnap.data() as PayoutAccount;
      const res = transitionPayout(payout, "paid", {
        by: admin.email || admin.uid,
        now: Date.now(),
        // the payout is credited internally — the reference IS the credit
        reference: `site-balance:${payoutId}`,
        note: note ?? "Credited to the trader's InspireTrade balance",
        account: acc,
      });
      if (!res.ok) throw new HttpError(409, res.error || "BAD_TRANSITION", "Payout cannot be paid");
      tx.set(payoutRef, res.payout);
      // P179 — apply the REDUCER's account patch (lastPayoutAt → the 14-day
      // cooldown, payoutSettled, keep-accounts back to "active") instead of
      // only clearing the reservation — the old hand-built patch silently
      // dropped the cooldown and the keep-account lifecycle.
      const patch: Record<string, any> = { payoutReservation: null, ...(res.accountPatch || {}) };
      if (acc.burnAfterPayout) {
        patch.status = "payout_burned"; // burn ONLY after a successful payout
        patch.finishedAt = Date.now(); // P248e — 30-day Finished-section TTL
      }
      tx.update(accRef, patch);
      return { payout, account: acc, next: res.payout };
    }
    // reject — release the reservation
    const res = transitionPayout(payout, "rejected", { by: admin.email || admin.uid, now: Date.now(), note });
    if (!res.ok) throw new HttpError(409, res.error || "BAD_TRANSITION", "Payout cannot be rejected");
    tx.set(payoutRef, res.payout);
    if (res.accountPatch) tx.update(accRef, res.accountPatch);
    return { payout, account: null, next: res.payout };
  });
  } catch (e: any) {
    const isAlready = e instanceof HttpError
      ? e.code === "ALREADY_PROCESSED"
      : String(e?.message || e).includes("ALREADY_PROCESSED");
    if (!(action === "approve" && isAlready)) throw e;
    const snap = await payoutRef.get().catch(() => null);
    const row = (snap?.exists ? snap.data() : null) as PayoutDoc | null;
    if (!row || row.status !== "paid") throw e;
    const stamped = (await db.ref(`economy/${uid}/payoutCredits/${payoutId}`).get().catch(() => null))?.val();
    if (stamped) throw e; // genuinely settled — keep the honest 409
    const amount = Math.round((Number(row.amountUsd) || 0) * 100) / 100;
    if (!(await creditPayoutOnce(db, uid, payoutId, amount))) {
      throw new HttpError(503, "CREDIT_RETRY", "Credit unfinished — retry in a moment");
    }
    return res.status(200).json({ ok: true, status: "paid", resumed: true });
  }

  const { payout, account, next } = claim;
  const amountUsd = Number(next.amountUsd) || 0;

  if (action === "approve") {
    // Credit the site balance atomically, exactly once (claim winner only).
    // economy/{uid}.coins is the USD-pegged site balance (shared/wallet.ts) —
    // the same balance the user asked the payout to land on. P179: the credit
    // now carries the payoutCredits/{payoutId} stamp INSIDE the same
    // transaction (money + stamp atomically) — a crash after the paid-claim
    // but before this credit is RESUMABLE below instead of stranding the
    // trader's money in a `paid` row that every retry 409s.
    await creditPayoutOnce(db, uid, payoutId, amountUsd);
  }

  // ---- notify the trader (site notification + automatic email) ------------
  const kind = next.kind as string | undefined;
  const kindL = kindLabel(kind);
  try {
    const u = await fdb.collection("users").doc(uid).get();
    const email = u.get("email") || null;
    // P197 (owner) — nickname first: the certificate and the email should
    // carry the trader's chosen handle, falling back to displayName.
    let name = u.get("displayName") || "Trader";
    try {
      const p = await db.ref(`users/${uid}/profile/username`).get();
      const nick = typeof p.val() === "string" ? p.val() : "";
      if (nick) name = nick;
    } catch { /* nickname is best-effort */ }
    if (email) {
      await sendPayoutEmail(
        action === "approve" ? "payout_approved" : "payout_rejected",
        {
          uid, pid: payoutId, kindLabel: kindL,
          accountSizeUsd: Number(payout.snapshot?.startingBalance) || 0,
          amountUsd, reference: next.reference || null,
          status: action === "approve" ? "Paid" : "Rejected",
          createdAt: Number(payout.createdAt) || Date.now(),
        },
        name, email,
      );
    }
    // P98.7 — the owner's APPROVAL issues the payout certificate: write the
    // full record as an audit mirror (the trader-facing read model derives
    // the same certificate from the payout ledger — approval-gated)
    if (action === "approve") {
      fdb.collection("payoutCertificates").doc(uid).collection("certs").doc(payoutId)
        .set(payoutCertRecord(next, name, kindL, Number(payout.snapshot?.startingBalance) || 0))
        .catch(() => {});
    }
  } catch { /* email is best-effort — never fail the decision */ }

  const notifId = `payout_${payoutId}_${action}`;
  try {
    await db.ref(`notifications/${uid}/${notifId}`).update({
      category: "wallet",
      priority: "important", // P155
      title: action === "approve"
        ? `Payout approved — $${amountUsd.toFixed(2)} credited`
        : `Payout request rejected — $${amountUsd.toFixed(2)}`,
      body: action === "approve"
        ? `Your ${kindL} payout of $${amountUsd.toFixed(2)} was approved and credited to your InspireTrade balance.`
        : `Your ${kindL} payout request of $${amountUsd.toFixed(2)} was rejected.${note ? ` Note: ${note}` : ""}`,
      url: action === "approve" ? "/wallet" : "/prop-firm",
      at: Date.now(),
      readAt: null,
    });
  } catch { /* notification is best-effort */ }

  await logLedger({
    type: action === "approve" ? "payout_paid_credited" : "payout_rejected",
    target: uid,
    account: aid,
    payoutId,
    amount: amountUsd,
    by: admin.email || admin.uid,
  });

  payoutsCache = null; // P142 — the queue just changed; next GET recomputes
  res.status(200).json({ ok: true, status: next.status, amountUsd });
});

function safeParse(raw: string): any {
  try { return JSON.parse(raw); } catch { return {}; }
}
