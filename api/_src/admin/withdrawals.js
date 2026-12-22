/**
 * /api/admin?action=withdrawals   (owner only)
 * GET  — list every withdrawal request (newest first, max 100).
 * POST — act on one request: { uid, id, action: "paid" | "rejected",
 *        reason?, ref? }. "rejected" refunds the reserved amount back to the
 *        user's balance EXACTLY ONCE (deduct-at-request model — see
 *        api/_src/wallet/withdraw.ts) and REQUIRES a reason. Both actions
 *        store owner id + timestamp, notify the user through the existing
 *        channels (notification center + the supportInbox thread) and record
 *        an optional payout reference on approval (P139).
 *
 * P150 — FORENSIC ROOT CAUSE (the P147 deposit proof applies VERBATIM here,
 * proven from the bundled SDK @firebase/database 1.0.8,
 * repoStartTransaction ~L11633):
 *   var currentState = repoGetLatestState(repo, path, undefined); // LOCAL cache ONLY
 *   var newVal = transaction.update(currentState.val());          // callback FIRST runs on the cache
 *   if (newVal === undefined) { transaction.onComplete(null, false, ...); }
 * On a cold/idle Vercel instance the local sync-tree cache for
 * withdrawals/{uid}/{id} is EMPTY_NODE → the claim callback saw null →
 * returned undefined → onComplete(null,false,...) → committed:false with NO
 * error and NO server contact → the old code answered 409 "Request is
 * already processed" while the row was STILL PENDING — the exact
 * "approve/reject fails, the panel keeps showing PENDING" production report.
 * The deposit flow got the LISTEN-FIRST repair in P147; withdrawals now get
 * the same repair, ADAPTED to their own shape (not a blind copy):
 *   · listen-first pre-read — a short-lived on('value') listener fills the
 *     local cache from the SERVER before the first transaction evaluation;
 *     it is torn down on EVERY exit path (error, verdict, return);
 *   · UNIFIED retry (P145 pattern) — clean aborts AND transaction errors
 *     retry (≤3 attempts) but ONLY while a fresh re-read still shows the row
 *     claimable; a financial operation is never retried blindly;
 *   · RESUME — a row already in the target state whose settlement never
 *     finished completes it instead of a lying 409 (a settled row with the
 *     settledAt marker short-circuits to an honest ok);
 *   · exactly-once refund — the economy write stamps refunds["wd:{id}"]
 *     INSIDE the same atomic write (mirror of the P144 credit stamp), so no
 *     retry, resume or double-click can ever refund twice; a refund that
 *     fails to converge is a retryable 503, never a fake success;
 *   · status semantics unchanged: pending|processing → paid|rejected
 *     (P92); the approve path still has NO balance write (the balance was
 *     debited at request time and the outbound payment remains the owner's
 *     external action with its optional reference — 402pay exposes no
 *     payout API, verified in P81).
 */
import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase";
import { applyPayoutToStats } from "../lib/payout-stats-core";
import { interpretWithdrawalClaim, refundStampKey } from "./withdraw-state";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default handle(async (req, res) => {
    const admin = await requireAdmin(req);
    const db = rtdb();
    if (req.method === "GET") {
        const snap = await db.ref("withdrawals").once("value");
        const all = (snap.val() || {});
        const list = [];
        for (const [uid, requests] of Object.entries(all)) {
            for (const [id, request] of Object.entries(requests || {})) {
                list.push({ ...request, uid, id });
            }
        }
        list.sort((a, b) => (b.at || 0) - (a.at || 0));
        return res.status(200).json({ ok: true, withdrawals: list.slice(0, 100) });
    }
    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
    const targetUid = String(body.uid || "");
    const id = String(body.id || "");
    const action = String(body.action || "");
    if (!targetUid || !id || !["paid", "rejected"].includes(action)) {
        throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (paid|rejected)");
    }
    const reason = String(body.reason || "").trim().slice(0, 300);
    const payoutRef = String(body.ref || "").trim().slice(0, 120);
    // P139 — a rejection is HONEST (the same rule the deposit flow already
    // enforces): the owner states the reason and it reaches the user via the
    // request row, the notification and the support thread.
    if (action === "rejected" && reason.length < 3) {
        throw new HttpError(400, "REASON_REQUIRED", "A rejection reason is required");
    }
    // P140 — stage logs (no PII — uid prefix and request id only).
    console.log("[admin.withdrawals] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
    const requestRef = db.ref(`withdrawals/${targetUid}/${id}`);
    // P150 — LISTEN-FIRST (the P147 proof): wait for the first SERVER event on
    // the exact claim path so the transaction's first evaluation sees the REAL
    // row instead of an empty cold cache.
    const claimPath = `withdrawals/${targetUid}/${id}`;
    let statusBefore = null;
    let rowFound = false;
    let listenErr = null;
    await new Promise((resolve) => {
        const onValue = (snap) => {
            const v = snap.val();
            rowFound = !!v;
            statusBefore = v?.status ?? null;
            console.log("[admin.withdrawals] stage=pre-read", JSON.stringify({ action, path: claimPath, rowFound, statusBefore, via: "listen" }));
            resolve();
        };
        const onCancel = (e) => {
            listenErr = e;
            console.log("[admin.withdrawals] stage=pre-read-error", JSON.stringify({ action, path: claimPath, ...dbErrDetail(e) }));
            resolve();
        };
        requestRef.on("value", onValue, onCancel);
    });
    if (listenErr) {
        const detail = dbErrDetail(listenErr);
        requestRef.off("value"); // nothing leaks on the error path either
        throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The database pre-read failed — the request is untouched and still pending. Original database error: ${detail.code}: ${detail.message}`);
    }
    // P84 §5 — atomic status claim (kept EXACTLY as the P92/P148 tests pin it):
    // pending|processing → paid|rejected in one transaction, so two concurrent
    // owner clicks can never BOTH settle. P150 — applyLocally:false (same as
    // deposits since P145) and callback-input forensics on every evaluation.
    let cbRuns = 0;
    const runClaim = () => requestRef.transaction((cur) => {
        cbRuns++;
        console.log("[admin.withdrawals] stage=claim-cb", JSON.stringify({ run: cbRuns, curNull: cur == null, curStatus: cur == null ? null : String(cur?.status ?? null) }));
        if (!cur || !["pending", "processing"].includes(cur.status))
            return undefined; // gone / already processed
        return {
            ...cur,
            status: action,
            reason: action === "rejected" ? reason : null,
            payoutRef: action === "paid" && payoutRef ? payoutRef : null,
            processedAt: Date.now(),
            processedBy: admin.email || admin.uid,
        };
    }, false);
    let claim = await runClaim();
    let attempts = 1;
    let current = null;
    while (!claim.committed && attempts < 3) {
        // P150 — UNIFIED retry: a CLEAN abort (committed:false, error undefined)
        // is the proven cold-cache signature and MUST retry exactly like an
        // errored attempt — but only while a fresh read still shows the row
        // claimable (someone else having processed it exits honestly below).
        current = (await requestRef.once("value")).val();
        const midVerdict = interpretWithdrawalClaim({ committed: false, hadError: !!claim.error, row: current, action: action });
        if (claim.error) {
            console.log("[admin.withdrawals] stage=claim-error", JSON.stringify({ attempt: attempts, path: claimPath, ...dbErrDetail(claim.error) }));
        }
        else {
            console.log("[admin.withdrawals] stage=claim-abort", JSON.stringify({ attempt: attempts, path: claimPath, midStatus: current?.status ?? null, cbRuns }));
        }
        if (midVerdict.kind !== "retry")
            break;
        await sleep(900 * attempts);
        claim = await runClaim();
        attempts++;
    }
    if (claim.committed) {
        current = claim.snapshot.val();
        console.log("[admin.withdrawals] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), amount: Number(current.amount || 0), refund: action === "rejected", attempt: attempts, cbRuns, statusBefore }));
    }
    else if (!current) {
        // the claim aborted on the LAST attempt — re-read the row ONCE and let
        // the state machine decide between conflict / resume / retry
        current = (await requestRef.once("value")).val();
    }
    // P150 — the listen-first cache has served its purpose (the claim landed
    // or the honest exit is decided); ALWAYS tear the listener down so a warm
    // lambda never accumulates realtime sockets across requests.
    requestRef.off("value");
    const verdict = interpretWithdrawalClaim({ committed: claim.committed, hadError: !!claim.error, row: current, action: action });
    if (verdict.kind === "retry") {
        // the row is STILL claimable — the claim could not be confirmed right
        // now; surface the ORIGINAL database error verbatim instead of a lie
        const detail = claim.error ? dbErrDetail(claim.error) : null;
        console.log("[admin.withdrawals] stage=claim-unconfirmed", JSON.stringify({ attempt: attempts, path: claimPath, committed: claim.committed, cbRuns, rowFound, statusBefore, statusAfter: current?.status ?? null, error: detail }));
        throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The status claim did not commit after ${attempts} attempt(s) — the request is untouched and still pending.${detail ? ` Original database error: ${detail.code}: ${detail.message}.` : ""} Try again in a few seconds.`);
    }
    if (verdict.kind === "missing") {
        throw new HttpError(409, "ALREADY_PROCESSED", "Request not found — refresh the panel and retry");
    }
    if (verdict.kind === "processed") {
        throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${verdict.status}`);
    }
    const resumed = verdict.kind === "resume";
    if (resumed && current?.settledAt) {
        // P150 — a fully settled row re-entered: every guarded step below would
        // no-op; answer the honest success instead of re-running the channels
        console.log("[admin.withdrawals] stage=resume-complete", JSON.stringify({ action, id: id.slice(0, 40) }));
        return res.status(200).json({ ok: true, status: action, resumed: true });
    }
    if (resumed) {
        console.log("[admin.withdrawals] stage=resume", JSON.stringify({ action, id: id.slice(0, 40), amount: Number(current.amount || 0) }));
    }
    if (action === "paid") {
        // P148 — LIVE PAYOUT COUNTER: the public aggregate is incremented ONLY
        // here (the claim winner, AFTER the pending→paid flip committed) and is
        // exactly-once via the paidIds marker inside the same atomic node — a
        // repeated click can never reach this line (the 409 loser) and a
        // concurrent duplicate aborts inside the transaction callback itself.
        // A stats failure NEVER affects the financial operation: it is a
        // statistic, not a balance — logged and skipped.
        try {
            const statsRes = await db
                .ref("publicStats/payouts")
                .transaction((cur) => applyPayoutToStats(cur, id, Math.round(Number(current.amount || 0) * 100)));
            console.log("[admin.withdrawals] stage=payout-stats", JSON.stringify({ id: id.slice(0, 40), counted: !!statsRes.committed, total: statsRes.snapshot?.val()?.successfulCount }));
        }
        catch (statsErr) {
            console.log("[admin.withdrawals] stage=payout-stats-error", JSON.stringify({ id: id.slice(0, 40), message: String(statsErr?.message || statsErr).slice(0, 200) }));
        }
    }
    if (action === "rejected") {
        // P150 — refund the reserved coins EXACTLY ONCE: the stamp
        // refunds["wd:{id}"] lives INSIDE the same atomic write that adds the
        // coins, so a repeated click, a retried pass or a resumed rejection
        // aborts on the stamp and can never double-refund. Only the claim
        // winner (or a resumable pass whose refund never landed) gets here.
        const amount = Number(current.amount || 0);
        const refund = await db
            .ref(`economy/${targetUid}`)
            .transaction((eco) => {
            if (eco?.refunds?.[refundStampKey(id)])
                return undefined; // already refunded — safe no-op
            return {
                ...(eco || { coins: 0, cases: 0 }),
                coins: (eco?.coins || 0) + amount,
                refunds: { ...(eco?.refunds || {}), [refundStampKey(id)]: { amount, at: Date.now(), by: admin.email || admin.uid } },
                updatedAt: Date.now(),
            };
        });
        // A non-converged refund (quota/throttle) is NOT a success: the row
        // stays rejected-but-unrefunded and RESUMABLE (re-clicking Reject or
        // the panel's Retry settlement re-runs the guarded refund), and the
        // owner gets a retryable 503 instead of a fake "rejected" toast.
        if (refund.error) {
            console.log("[admin.withdrawals] stage=refund-error", JSON.stringify({ id: id.slice(0, 40), detail: String(refund.error?.code || refund.error?.message || refund.error).slice(0, 120) }));
            throw new HttpError(503, "REFUND_RETRY_EXHAUSTED", "The refund could not be confirmed — it will complete on the next attempt. Try again in a few seconds.");
        }
        if (!refund.committed) {
            // the stamp aborted = the refund had ALREADY landed (a resumed pass
            // reached a refunded row) — success, no second refund
            console.log("[admin.withdrawals] stage=refund-idempotent", JSON.stringify({ id: id.slice(0, 40) }));
        }
    }
    // P150 — the settlement marker: everything after the claim (refund /
    // payout record / channels) has landed; a later resume short-circuits.
    await requestRef.child("settledAt").set(Date.now()).catch(() => { });
    // P139 — notify through BOTH existing channels (the deposit flow already
    // does): the notification center and the user's own support thread.
    const rail = current.methodLabel || current.method || "crypto";
    // P155 — wallet category + priority (a paid payout is a financial event
    // → critical: never suppressible in the in-app history)
    await db.ref(`notifications/${targetUid}/withdraw_${id}`).set({
        category: "wallet",
        priority: action === "paid" ? "critical" : "important",
        title: action === "paid" ? "Withdrawal approved" : "Withdrawal rejected",
        body: action === "paid"
            ? `$${current.amount} payout via ${rail} has been sent${current.payoutRef ? ` — reference: ${current.payoutRef}` : ""}.`
            : `Your $${current.amount} withdrawal request was rejected: ${current.reason}. The full amount has been returned to your balance.`,
        url: "/wallet", at: Date.now(), readAt: null,
    }).catch(() => { });
    await db.ref(`supportInbox/${targetUid}`).push({
        uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
        text: action === "paid"
            ? `✅ Withdrawal request ${id} APPROVED — $${current.amount} via ${rail}${current.payoutRef ? `, payout reference: ${current.payoutRef}` : ""}.`
            : `❌ Withdrawal request ${id} REJECTED — reason: ${current.reason}. The full $${current.amount} has been refunded to your balance. If you believe this is a mistake, reply here.`,
        at: Date.now(),
    }).catch(() => { });
    await logLedger({
        type: action === "paid" ? "withdraw_paid" : "withdraw_rejected",
        target: targetUid,
        amount: current.amount,
        by: admin.email || admin.uid,
        payoutRef: current.payoutRef || null,
        reason: action === "rejected" ? current.reason : undefined,
    });
    console.log("[admin.withdrawals] stage=done", JSON.stringify({ action, id: id.slice(0, 40), attempt: attempts, resumed }));
    res.status(200).json({ ok: true, status: action, resumed });
});
function safeParse(raw) {
    try {
        return JSON.parse(raw);
    }
    catch {
        return {};
    }
}
// P150 — the ORIGINAL database error, verbatim: code + message + stack-head
// (the P145 discipline: stage logs and 503 bodies carry the REAL failure).
function dbErrDetail(e) {
    return {
        code: String(e?.code || e?.name || "unknown").slice(0, 60),
        message: String(e?.message || e).slice(0, 240),
        stack: String(e?.stack || "").split("\n").slice(0, 4).join(" | ").slice(0, 400),
    };
}
