/**
 * /api/admin?action=partners   (owner only — requireAdmin)
 *
 * PHASE 101 — the owner-side Partner Program management surface.
 *
 * GET    — { applications: [...], partners: [...], withdrawals: [...] }
 *          every application (pending/rejected) with its channels, the
 *          approved partners with their live stats + balances, and the
 *          open commission-withdrawal requests. Applicant emails resolved
 *          from the profiles for review convenience.
 *
 * POST   — { uid, action, ... }
 *   approve                — pending/rejected → approved; guarantees the
 *                            permanent referral code exists (refCodes-backed,
 *                            collision-free) and snapshots it onto the record
 *   reject { reason? }     — pending → rejected (reason stored, shown to the
 *                            partner; re-apply stays blocked)
 *   allow-reapply          — rejected → clears the block so the user can
 *                            submit a fresh application
 *   suspend                — approved → suspended (earns nothing while
 *                            suspended; the attribution survives)
 *   reactivate             — suspended → approved
 *   release { rowId }      — commission pending → available (owner bypass)
 *   reverse { rowId, reason? } — unpaid commission → reversed (paid refuses)
 *   withdrawal { wid, action: "paid"|"rejected" }
 *                          — settled a reserved partner payout: "paid" moves
 *                            the reserve to paid, "rejected" returns it to
 *                            available EXACTLY once (status-guarded tx)
 *
 * Every transition is a status-guarded RTDB transaction — two concurrent
 * admin clicks can never double-move money (the loser gets 409).
 */
import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase.ts";
import { newPartnerCode } from "../lib/partner-core.ts";
import { releasePartnerCommission, reversePartnerCommission } from "../lib/partner-ledger.ts";

function safeParse(raw: any): any {
  try { return typeof raw === "string" ? JSON.parse(raw) : raw || {}; } catch { return {}; }
}

/**
 * P179 — the WITHDRAWAL SETTLEMENT MONEY MOVE, made safe.
 *
 * The old code ran two transactions: the status claim, then a balance move
 * whose reject-refund path carried a nonsense solvency guard
 * (`available < amount → abort`) — a refund ADDS money that was already
 * reserved at request time and must never be refused for "insufficient
 * funds". When concurrent withdrawals had drained the available bucket, the
 * refund silently aborted while the row already read `rejected` and the
 * endpoint answered 200 — a permanent, invisible fund loss (P0).
 *
 * Now ONE idempotent transaction on partners/{uid}/balances applies the move
 * (paid += amount, or the UNCONDITIONAL refund available += amount) and
 * records the exactly-once stamp settled/{wid} ATOMICALLY — the money move
 * and its stamp can never diverge, a replay is a no-op, and a settlement
 * killed between the old two writes is resumable (the caller re-invokes).
 * Every transaction arm returns a VALUE (the P119 never-return-undefined
 * rule), so a fresh function instance always reaches the server round.
 *
 * Exported for the P179 behavioral tests (tests/p179-partner-settlement.test.ts)
 * which drive this exact money move against a fake admin-SDK transaction.
 */
export async function settleBalanceMove(db: any, uid: string, wid: string, act: "paid" | "rejected", amount: number): Promise<boolean> {
  const tx = await db.ref(`partners/${uid}/balances`).transaction((cur: any) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, settled: {}, ...(cur || {}) };
    if (b.settled?.[wid]) return cur ?? b; // exactly once — the stamp is present
    const next = { ...b, settled: { ...(b.settled || {}), [wid]: act } };
    if (act === "paid") {
      next.paid = Math.round((b.paid + amount) * 100) / 100;
    } else {
      // P0 fix — the refund is UNCONDITIONAL: the reserve was debited at
      // request time, so it goes back regardless of the current available.
      next.available = Math.round((b.available + amount) * 100) / 100;
    }
    return next;
  });
  const after = tx?.snapshot?.val?.() || null;
  // Return is stamp-based (not tx.committed): a replay of an already-settled
  // withdrawal reaches the server round, sees the stamp and must report
  // settled=true WITHOUT moving money again — across both the real SDK (an
  // unchanged value commits) and test harnesses (they report committed=false).
  return !!after && after?.settled?.[wid] === act;
}

/** Guarantees the caller has a permanent, collision-free referral code. */
async function ensurePartnerCode(db: any, uid: string): Promise<string> {
  const node = (await db.ref(`referrals/${uid}`).get()).val() as any;
  if (node?.code) return String(node.code);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newPartnerCode();
    const taken = (await db.ref(`refCodes/${code}`).get()).val();
    if (taken && taken !== uid) continue;
    const tx = await db.ref(`referrals/${uid}`).transaction((cur: any) => {
      if (cur?.code) return cur;
      return { ...(cur || {}), code, createdAt: Date.now() };
    });
    const committed = tx?.snapshot?.val?.()?.code;
    if (!tx.committed || !committed) continue;
    if (taken !== uid) await db.ref(`refCodes/${code}`).set(uid);
    return String(committed);
  }
  throw new HttpError(500, "CODE_GEN_FAILED", "Could not create a referral code, try again");
}

async function resolveEmails(db: any, uids: string[]): Promise<Record<string, { email: string | null; name: string | null; username: string | null }>> {
  const out: Record<string, { email: string | null; name: string | null; username: string | null }> = {};
  await Promise.all(uids.slice(0, 120).map(async (uid) => {
    try {
      const prof = (await db.ref(`users/${uid}`).get()).val() as any;
      out[uid] = {
        email: typeof prof?.email === "string" ? prof.email : null,
        name: typeof prof?.name === "string" ? prof.name : null,
        username: typeof prof?.username === "string" ? prof.username : null,
      };
    } catch { out[uid] = { email: null, name: null, username: null }; }
  }));
  return out;
}

/** run an RTDB read; failures carry the REAL message to the owner toast
 *  (a bare throw used to surface as a meaningless "Unexpected server
 *  error" — the exact "nothing I can act on" failure mode) */
async function txRead(db: any, path: string) {
  try { return await db.ref(path).get(); }
  catch (e: any) { throw new HttpError(500, "PARTNER_READ_FAILED", `Partners read failed: ${String(e?.message || e).slice(0, 140)}`); }
}

/** run an RTDB transaction; failures carry the REAL message to the owner */
async function txRun(db: any, path: string, fn: (cur: any) => any) {
  try { return await db.ref(path).transaction(fn); }
  catch (e: any) { throw new HttpError(500, "PARTNER_TX_FAILED", `Partners transaction failed: ${String(e?.message || e).slice(0, 140)}`); }
}

/**
 * P114 — approve core, db-injected so the behavioral tests drive the REAL
 * logic (the handler below stays a thin JSON wrapper).
 *
 * Forensic summary of the owner-reported failures: the RTDB transaction
 * ABORTS (committed=false) whenever the update function returns the value
 * unchanged (already-approved no-op) or undefined (record missing at that
 * exact path) — the old code surfaced both as a misleading "already
 * processed" 409. The flow now: honest 404 for a missing record (BEFORE any
 * side effect — a bogus uid must never mint a referral code), a fresh
 * referral code for a real application, IDEMPOTENT success on
 * already-approved (double click / stale panel), one fresh retry after an
 * unexpected abort, and any residual failure carries the stored status into
 * the error AND the Diag ledger.
 */
export async function approvePartner(db: any, uid: string): Promise<{ status: "approved"; code: string; already: boolean }> {
  const pre = (await txRead(db, `partners/${uid}`)).val() as any;
  if (!pre) {
    await logLedger({ type: "partner_action_aborted", uid, action: "approve", reason: "record-missing" }).catch(() => {});
    throw new HttpError(404, "PARTNER_NOT_FOUND", "No partner application for this uid — press Refresh and try again");
  }
  const code = await ensurePartnerCode(db, uid);
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  // P119 — THE PRODUCTION ROOT CAUSE. lib/firebase.ts documents (proven in
  // production, Phase 26) that on a fresh function instance the RTDB
  // transaction's first speculative run receives a LOCALLY-NULL cache, and an
  // update fn that returns `undefined` aborts INSTANTLY without ever
  // consulting the server — the retry then re-runs the same locally-null pass,
  // so a record that EXISTS (the panel lists it!) was never seen and every
  // approve landed as 409 "record status: missing". decrementCounter was
  // converted to the never-undefined pattern in Phase 26; these partner
  // transactions were not. The rule now: NEVER return undefined — return the
  // built write (spreading the pre-read snapshot when cur is locally null) so
  // the SDK performs the server round, which re-runs this fn with the REAL
  // record before committing. If the record vanished between the pre-read and
  // the round, the pre snapshot is written back — the owner explicitly
  // approved a record that existed at click time.
  const approveTx = (cur: any) => {
    if (cur?.status === "approved") return cur; // loser of a race keeps existing
    return { ...(cur || pre), status: "approved", reviewedAt: Date.now(), reviewedBy: "owner", rejectionReason: null, approvedCode: code, approveToken: token };
  };
  let tx = await txRun(db, `partners/${uid}`, approveTx);
  if (!tx?.committed) tx = await txRun(db, `partners/${uid}`, approveTx); // one fresh retry
  const after = tx?.snapshot?.val?.() || null;
  if (after?.status === "approved") {
    // committed here OR already approved by a concurrent/duplicate click —
    // both satisfy the owner's intent, so both are a success
    const already = !(tx?.committed && after?.approveToken === token);
    if (!already) await logLedger({ type: "partner_approved", uid, code, by: "owner" });
    return { status: "approved", code, already };
  }
  await logLedger({ type: "partner_action_aborted", uid, action: "approve", storedStatus: String(after?.status ?? "missing") }).catch(() => {});
  throw new HttpError(409, "ALREADY_PROCESSED", `Approve did not land (record status: ${String(after?.status || "missing")}) — press Refresh and try again`);
}

/** P114 — reject core (same hardening as approve, db-injected for tests). */
export async function rejectPartner(db: any, uid: string, reason: string): Promise<{ status: "rejected"; already?: boolean }> {
  const existing = await txRead(db, `partners/${uid}`);
  if (!existing.val()) throw new HttpError(404, "PARTNER_NOT_FOUND", "No partner application for this uid");
  if (existing.val()?.status === "rejected") {
    return { status: "rejected", already: true };
  }
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  // P119 — same never-undefined rule as approve (see the comment there): the
  // locally-null speculative pass returns the pre-read snapshot so the server
  // round actually happens; the already-rejected early return above keeps the
  // double-click idempotent.
  const rejectTx = (cur: any) => {
    if (cur?.status === "rejected") return cur;
    return { ...(cur || existing.val()), status: "rejected", reviewedAt: Date.now(), reviewedBy: "owner", rejectionReason: reason || null, rejectToken: token };
  };
  let tx = await txRun(db, `partners/${uid}`, rejectTx);
  if (!tx?.committed) tx = await txRun(db, `partners/${uid}`, rejectTx); // one fresh retry
  const after = tx?.snapshot?.val?.() || null;
  if (after?.status === "rejected") {
    if (tx?.committed && after?.rejectToken === token) await logLedger({ type: "partner_rejected", uid, reason: reason || null });
    return { status: "rejected" };
  }
  await logLedger({ type: "partner_action_aborted", uid, action: "reject", storedStatus: String(after?.status ?? "missing") }).catch(() => {});
  throw new HttpError(409, "ALREADY_PROCESSED", `Reject did not land (record status: ${String(after?.status || "missing")}) — press Refresh and try again`);
}

export default handle(async (req: any, res: any) => {
  const admin = await requireAdmin(req);
  void admin;
  const db = rtdb();
  const body = safeParse(req.body);
  const url = new URL(req.url || "/", "http://localhost");
  const method = req.method === "POST" ? "POST" : "GET";
  const action = String(body?.action || url.searchParams.get("action") || "");

  // ---------------- POST: owner transitions ----------------
  if (method === "POST") {
    const uid = String(body?.uid || "").trim();
    if (!uid) throw new HttpError(400, "UID_REQUIRED", "Partner uid required");

    // P112.4 — every transition lands its attempt in the ledger BEFORE any
    // RTDB work, so the Diag surface always shows what the owner clicked
    // even if the function dies mid-way (best-effort).
    await logLedger({ type: "partner_action_attempt", uid, action }).catch(() => {});

    if (action === "approve") {
      // P114 — the transition logic lives in the db-injected core above so
      // the behavioral tests run the REAL code the owner clicks
      const r = await approvePartner(db, uid);
      return res.status(200).json({ ok: true, ...r });
    }

    if (action === "reject") {
      const reason = String(body?.reason || "").trim().slice(0, 500);
      const r = await rejectPartner(db, uid, reason);
      return res.status(200).json({ ok: true, ...r });
    }

    if (action === "allow-reapply") {
      await db.ref(`partners/${uid}/allowReapply`).set(true);
      await logLedger({ type: "partner_reapply_allowed", uid });
      return res.status(200).json({ ok: true });
    }

    if (action === "suspend" || action === "reactivate") {
      const to = action === "suspend" ? "suspended" : "approved";
      const from = action === "suspend" ? "approved" : "suspended";
      const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
      const tx = await db.ref(`partners/${uid}`).transaction((cur: any) => {
        if (!cur || cur.status !== from) return cur; // only the exact source state transitions
        return { ...cur, status: to, reviewedAt: Date.now(), reviewedBy: "owner", stateToken: token };
      });
      const after = tx?.snapshot?.val?.() || null;
      if (!tx.committed || after?.stateToken !== token) {
        throw new HttpError(409, "ALREADY_PROCESSED", `Partner is not ${from}`);
      }
      await logLedger({ type: `partner_${action}`, uid });
      return res.status(200).json({ ok: true, status: to });
    }

    if (action === "release") {
      const r = await releasePartnerCommission(String(body?.rowId || ""));
      if (!r.ok) throw new HttpError(409, r.error || "NOT_PENDING", "Commission cannot be released");
      return res.status(200).json({ ok: true });
    }

    if (action === "reverse") {
      const r = await reversePartnerCommission(String(body?.rowId || ""), String(body?.reason || ""));
      if (!r.ok) throw new HttpError(409, r.error || "NOT_REVERSIBLE", r.error === "ALREADY_PAID" ? "Commission was already paid — record it manually" : "Commission cannot be reversed");
      return res.status(200).json({ ok: true });
    }

    if (action === "withdrawal") {
      const wid = String(body?.wid || "");
      const act = String(body?.widAction || body?.subAction || "");
      if (!wid || !["paid", "rejected"].includes(act)) {
        throw new HttpError(400, "BAD_REQUEST", "wid + widAction (paid|rejected) required");
      }
      const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
      const tx = await db.ref(`partnerWithdrawals/${uid}/${wid}`).transaction((cur: any) => {
        if (!cur || cur.status !== "pending") return cur; // exactly-once guard
        return { ...cur, status: act === "paid" ? "paid" : "rejected", reviewedAt: Date.now(), reviewToken: token };
      });
      const after = tx?.snapshot?.val?.() || null;
      if (!tx.committed || after?.reviewToken !== token) {
        // P179 — RESUME PATH: the old two-write settlement could flip the row
        // and then die before the balance move (or silently abort the reject
        // refund — the P0 fund-loss bug). If the row is settled but its
        // balance stamp is missing, FINISH the money move instead of
        // answering 409 forever.
        const settled = after && (after.status === "paid" || after.status === "rejected") ? after : null;
        if (!settled) throw new HttpError(409, "ALREADY_PROCESSED", "This withdrawal was already processed");
        const amount = Math.round(Number(settled.amount) * 100) / 100;
        if (!Number.isFinite(amount) || amount <= 0) {
          throw new HttpError(400, "BAD_AMOUNT", "Withdrawal row carries an invalid amount");
        }
      const moved = await settleBalanceMove(db, uid, wid, settled.status as "paid" | "rejected", amount);
      if (!moved) throw new HttpError(503, "SETTLEMENT_RETRY", "Settlement unfinished — retry in a moment");
      await notifyPartnerWithdrawalSettled(db, uid, wid, settled.status as "paid" | "rejected", amount, settled.methodLabel || settled.method || null);
      await logLedger({ type: `partner_withdrawal_${settled.status}`, uid, requestId: wid, amount, resumed: true });
      return res.status(200).json({ ok: true, status: settled.status, resumed: true });
      }
      const amount = Math.round(Number(after.amount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError(400, "BAD_AMOUNT", "Withdrawal row carries an invalid amount");
      }
      const moved = await settleBalanceMove(db, uid, wid, act as "paid" | "rejected", amount);
      if (!moved) throw new HttpError(503, "SETTLEMENT_RETRY", "Settlement unfinished — retry in a moment");
      await notifyPartnerWithdrawalSettled(db, uid, wid, act as "paid" | "rejected", amount, after.methodLabel || after.method || null);
      await logLedger({ type: `partner_withdrawal_${act}`, uid, requestId: wid, amount, resumed: false });
      return res.status(200).json({ ok: true, status: act });
    }

    throw new HttpError(400, "BAD_ACTION", "Unknown partners action");
  }

  // ---------------- GET: the review surface ----------------
  // ?detail=UID — one partner's commission history (owner inspection view)
  const detailUid = String(body?.detail || url.searchParams.get("detail") || "");
  if (detailUid) {
    const snap = await db.ref("partnerCommissions").orderByChild("partnerUid").equalTo(detailUid).limitToLast(100).get().catch(() => null);
    const rows = (snap?.val() || {}) as Record<string, any>;
    const commissions = Object.values(rows)
      .sort((a: any, b: any) => (b?.createdAt || 0) - (a?.createdAt || 0))
      .map((row: any) => ({
        rowId: row.key ?? null,
        createdAt: row.createdAt, kind: row.kind ?? null, priceUsd: row.priceUsd,
        pct: row.pct, amountUsd: row.amountUsd, status: row.status,
        customerUid: row.customerUid, source: row.source,
      }));
    const wdSnap = await db.ref(`partnerWithdrawals/${detailUid}`).get().catch(() => null);
    const wdRows = Object.entries((wdSnap?.val() || {}) as Record<string, any>).map(([wid, w]) => ({
      wid, amount: w.amount, method: w.method, methodLabel: w.methodLabel, status: w.status, at: w.at, reviewedAt: w.reviewedAt ?? null,
    })).sort((a, b) => b.at - a.at);
    return res.status(200).json({ ok: true, commissions, withdrawals: wdRows });
  }

  const [partnersSnap, withdrawalsSnap] = await Promise.all([
    db.ref("partners").get(),
    db.ref("partnerWithdrawals").get().catch(() => null),
  ]);
  const partnersVal = (partnersSnap.val() || {}) as Record<string, any>;

  const applications: any[] = [];
  const approvedRows: any[] = [];
  const uidList: string[] = [];
  // P179 (audit P2) — the real referral count lives in referrals/{uid}/count
  // (incremented at the atomic attribution claim); partners/{uid}/counters/
  // registered has NO writer, so the owner panel always showed 0. Fetch the
  // authoritative count per approved partner (bounded set, one read each).
  const referralCounts = new Map<string, number>();
  await Promise.all(Object.entries(partnersVal).filter(([, p]) => (p as any).status === "approved" || (p as any).status === "suspended").map(async ([rUid]) => {
    const c = await db.ref(`referrals/${rUid}/count`).get().catch(() => null);
    const n = Number(c?.val()) || 0;
    if (n > 0) referralCounts.set(rUid, n);
  }));
  for (const [uid, p] of Object.entries(partnersVal)) {
    uidList.push(uid);
    const row = {
      uid,
      name: p.name, country: p.country,
      // PHASE 103 — the owner's panel must never crash on odd record shapes:
      // channels written as an object instead of an array (script-created test
      // applications) used to break the applications section client-side.
      channels: Array.isArray(p.channels) ? p.channels : p.channels && typeof p.channels === "object" ? Object.values(p.channels) : [],
      description: typeof p.description === "string" ? p.description : "", status: p.status,
      appliedAt: p.appliedAt ?? null, reviewedAt: p.reviewedAt ?? null,
      rejectionReason: p.rejectionReason ?? null, allowReapply: p.allowReapply === true,
      referralCode: p.approvedCode ?? null,
      counters: {
        clicks: Number(p.counters?.clicks) || 0,
        registered: Math.max(Number(p.counters?.registered) || 0, referralCounts.get(uid) || 0),
        purchases: Number(p.counters?.purchases) || 0,
      },
      balances: { pending: Number(p.balances?.pending) || 0, available: Number(p.balances?.available) || 0, paid: Number(p.balances?.paid) || 0, reversed: Number(p.balances?.reversed) || 0 },
    };
    if (p.status === "approved" || p.status === "suspended") approvedRows.push(row);
    else applications.push(row);
  }
  applications.sort((a, b) => (b.appliedAt || 0) - (a.appliedAt || 0));
  approvedRows.sort((a, b) => (b.reviewedAt || 0) - (a.reviewedAt || 0));

  // open withdrawals (pending first, newest first) + a bounded history tail
  const wRows: any[] = [];
  const wVal = (withdrawalsSnap?.val() || {}) as Record<string, Record<string, any>>;
  for (const [uid, reqs] of Object.entries(wVal)) {
    for (const [id, w] of Object.entries(reqs || {})) {
      wRows.push({ uid, wid: id, amount: w.amount, method: w.method, methodLabel: w.methodLabel, details: w.details, status: w.status, at: w.at, reviewedAt: w.reviewedAt ?? null });
    }
  }
  wRows.sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) || b.at - a.at);

  const emails = await resolveEmails(db, uidList);
  return res.status(200).json({
    ok: true,
    applications,
    partners: approvedRows,
    withdrawals: wRows.slice(0, 200),
    emails,
  });
});

/**
 * P187 R1 — THE MISSING WITHDRAWAL NOTIFICATION (owner report: "when the
 * Owner approves a withdrawal the user never learns the money was sent").
 * The wallet-withdrawal path (admin/withdrawals.ts) has always written the
 * notification; the PARTNER commission settle never did — fixed at the root.
 *
 * Idempotent by construction: one STABLE key `partnerwd_{wid}` written with
 * .set() after the balance move has actually landed — a retry, a resume pass
 * or a double owner-click rewrites the same record, never a duplicate. The
 * paid body is bilingual (en + uz) per the owner's wording; paid is a
 * financial event → critical priority (never suppressible in the history).
 */
async function notifyPartnerWithdrawalSettled(
  db: ReturnType<typeof rtdb>,
  uid: string,
  wid: string,
  status: "paid" | "rejected",
  amount: number,
  methodLabel: string | null,
): Promise<void> {
  const rail = methodLabel ? ` via ${methodLabel}` : "";
  const amountStr = `$${amount.toFixed(2).replace(/\\.00$/, "")}`;
  await db
    .ref(`notifications/${uid}/partnerwd_${wid}`)
    .set({
      category: "wallet",
      priority: status === "paid" ? "critical" : "important",
      title: status === "paid" ? "Withdrawal approved" : "Withdrawal rejected",
      body:
        status === "paid"
          ? `Your withdrawal request has been approved and your payment has been sent. ${amountStr}${rail}.`
          : `Your commission withdrawal request was rejected — the full ${amountStr} has been returned to your available balance.`,
      bodyUz:
        status === "paid"
          ? `Sizning pul yechish so‘rovingiz tasdiqlandi va to‘lov amalga oshirildi. ${amountStr}${rail}.`
          : `Komissiya yechish so‘rovingiz rad etildi — to‘liq ${amountStr} balansingizga qaytarildi.`,
      url: "/wallet",
      at: Date.now(),
      readAt: null,
    })
    .catch(() => { /* the settlement itself must never fail on a notification */ });
}
