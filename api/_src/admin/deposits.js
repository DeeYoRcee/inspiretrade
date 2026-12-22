/**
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
 *
 * P144 — the PENDING → APPROVED / PENDING → REJECTED state machine is
 * interpreted by ./deposit-state (pure, unit-tested). The claim has THREE
 * outcomes the pre-P144 code collapsed into one misleading 409:
 *   a) committed — this pass won; it settles the row (double credit
 *      impossible);
 *   b) aborted WITHOUT error — a genuine state conflict (already approved /
 *      rejected / row missing) → accurate 409 ALREADY_PROCESSED;
 *   c) aborted WITH error — the RTDB transaction could not converge
 *      (throttle / quota / latency): the row is STILL PENDING. The old code
 *      re-read it and answered 409 "Request is already pending" — the exact
 *      production failure the owner reported. It now retries once inline and
 *      otherwise answers 503 CLAIM_RETRY_EXHAUSTED (retryable, honest).
 *
 * Exactly-once credit (P144): the economy transaction stamps
 * credits["dep:{id}"] INSIDE the same write that adds the coins — the credit
 * and its marker commit atomically, so a repeated or resumed approval
 * aborts on the stamp and can never double-credit. A credit that fails to
 * converge throws a retryable 503; the row stays approved-but-uncredited
 * and RESUMABLE (re-clicking Approve re-runs the guarded credit — the
 * stamp makes that safe), so a failed operation never silently becomes a
 * completed one.
 */
import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase";
import { createAccount } from "../trading/store";
import { grantXpOnce } from "../lib/xp-server";
import { propXpForPurchase } from "../../../shared/xp";
import { creditPartnerCommission } from "../lib/partner-ledger";
import { interpretClaim, creditStampKey } from "./deposit-state";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default handle(async (req, res) => {
    const admin = await requireAdmin(req);
    const db = rtdb();
    if (req.method === "GET") {
        const snap = await db.ref("depositRequests").once("value");
        const all = (snap.val() || {});
        const list = [];
        for (const [uid, requests] of Object.entries(all)) {
            for (const [id, request] of Object.entries(requests || {})) {
                list.push({ ...request, uid, id });
            }
        }
        list.sort((a, b) => (b.at || 0) - (a.at || 0));
        const rows = list.slice(0, 200);
        // older rows predate the username stamp — resolve them once for search
        await Promise.all(rows.map(async (row) => {
            if (row.username)
                return;
            try {
                const prof = (await db.ref(`users/${row.uid}/profile`).get()).val();
                row.username = String(prof?.username || prof?.usernameKey || prof?.displayName || "").slice(0, 60) || null;
            }
            catch {
                row.username = row.username ?? null;
            }
        }));
        return res.status(200).json({ ok: true, deposits: rows });
    }
    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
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
    // P140 — stage logs: the Vercel log shows exactly how far a click got
    // (no PII — uid prefix and request id only).
    console.log("[admin.deposits] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
    const requestRef = db.ref(`depositRequests/${targetUid}/${id}`);
    // P84 §4 — atomic status claim (same race fix as the withdrawals handler):
    // two concurrent approvals can never double-credit the balance.
    // P147 — PROVEN ROOT CAUSE (read from the bundled SDK source:
    // @firebase/database 1.0.8, repoStartTransaction ~L11633):
    //   var currentState = repoGetLatestState(repo, path, undefined); // LOCAL sync-tree cache ONLY
    //   var newVal = transaction.update(currentState.val());          // callback FIRST runs on the cache
    //   if (newVal === undefined) { transaction.onComplete(null, false, ...); }
    // On a cold/idle Vercel instance the path's cache is EMPTY_NODE → the
    // callback sees null → returns undefined → onComplete(null,false,...) →
    // committed:false with NO error and NO server contact — exactly the
    // production "did not commit after 1 attempt(s)" screenshot (P145's loop
    // only retried on claim.error, so a clean abort never retried).
    // applyLocally:false does NOT change this: it only suppresses local event
    // raising; the first evaluation still runs against the cache.
    // THE CANONICAL SERVERLESS REPAIR — LISTEN-FIRST: register a short-lived
    // value listener on the EXACT path and wait for its first server event,
    // so the local cache holds the REAL row before the transaction's first
    // evaluation (the same SDK lines then send a real conditional write and
    // converge via repoRerunTransactions). The listener is created and torn
    // down INSIDE this request — nothing leaks across invocations.
    const claimPath = `depositRequests/${targetUid}/${id}`;
    let statusBefore = null;
    let rowFound = false;
    let listenErr = null;
    await new Promise((resolve) => {
        const onValue = (snap) => {
            const v = snap.val();
            rowFound = !!v;
            statusBefore = v?.status ?? null;
            console.log("[admin.deposits] stage=pre-read", JSON.stringify({ action, path: claimPath, rowFound, statusBefore, via: "listen" }));
            resolve();
        };
        const onCancel = (e) => {
            listenErr = e;
            console.log("[admin.deposits] stage=pre-read-error", JSON.stringify({ action, path: claimPath, ...dbErrDetail(e) }));
            resolve();
        };
        requestRef.on("value", onValue, onCancel);
    });
    if (listenErr) {
        const detail = dbErrDetail(listenErr);
        requestRef.off("value"); // P147 — nothing leaks on the error path either
        throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The database pre-read failed — the request is untouched and still pending. Original database error: ${detail.code}: ${detail.message}`);
    }
    const rowFoundCaptured = rowFound;
    const statusBeforeCaptured = statusBefore;
    let cbRuns = 0;
    const runClaim = () => requestRef.transaction((cur) => {
        // P147 — callback-input forensics (owner §4): what the SDK actually
        // handed the callback, on EVERY evaluation (the SDK may re-run it on
        // server mismatches — repoRerunTransactions).
        cbRuns++;
        console.log("[admin.deposits] stage=claim-cb", JSON.stringify({ run: cbRuns, curNull: cur == null, curStatus: cur == null ? null : String(cur?.status ?? null) }));
        if (!cur || cur.status !== "pending")
            return undefined;
        return {
            ...cur,
            status: action === "approve" ? "approved" : "rejected",
            reason: action === "reject" ? reason : null,
            processedAt: Date.now(),
            processedBy: admin.email || admin.uid,
            // P138 fix — read the callback's own value (cur): the old expression
            // referenced `current`, which is declared only AFTER the transaction
            // (TDZ ReferenceError), so EVERY approve/reject of a pending request
            // threw a 500 and the owner could neither approve nor reject.
            transactionRef: action === "approve" && cur?.kind !== "prop" ? `deposit:${id}` : null,
        };
    }, false); // P145 — applyLocally:false (keeps local events quiet; the listen above owns the cache)
    let claim = await runClaim();
    let attempts = 1;
    let current = null;
    while (!claim.committed && attempts < 3) {
        // P147 — UNIFIED retry: a CLEAN abort (committed:false, error undefined)
        // is the proven cold-cache signature and MUST retry exactly like an
        // errored attempt — but only while a fresh read still shows the row
        // PENDING (someone else having processed it exits honestly below).
        current = (await requestRef.once("value")).val();
        const midVerdict = interpretClaim({ committed: false, hadError: false, row: current, action: action });
        if (claim.error) {
            console.log("[admin.deposits] stage=claim-error", JSON.stringify({ attempt: attempts, path: claimPath, ...dbErrDetail(claim.error) }));
        }
        else {
            console.log("[admin.deposits] stage=claim-abort", JSON.stringify({ attempt: attempts, path: claimPath, midStatus: current?.status ?? null, cbRuns }));
        }
        if (midVerdict.kind !== "retry")
            break;
        await sleep(900 * attempts);
        claim = await runClaim();
        attempts++;
    }
    if (claim.committed) {
        current = claim.snapshot.val();
        console.log("[admin.deposits] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), kind: String(current.kind || "deposit"), amount: Number(current.amount || 0), attempt: attempts, cbRuns, statusBefore: statusBeforeCaptured }));
    }
    else if (!current) {
        // the claim aborted on the LAST attempt — re-read the row ONCE and let
        // the state machine decide between conflict / resume / retry (P144,
        // see deposit-state.ts)
        current = (await requestRef.once("value")).val();
    }
    // P147 — the listen-first cache has served its purpose (the claim landed
    // or the honest exit is decided); ALWAYS tear the listener down so a warm
    // lambda never accumulates realtime sockets across requests.
    requestRef.off("value");
    const verdict = interpretClaim({ committed: claim.committed, hadError: !!claim.error, row: current, action: action });
    if (verdict.kind === "retry") {
        // the row is STILL PENDING — the claim could not be confirmed right now;
        // surface the ORIGINAL database error verbatim (code + message in the
        // response, stack-head in the logs) instead of a generic note
        const detail = claim.error ? dbErrDetail(claim.error) : null;
        console.log("[admin.deposits] stage=claim-unconfirmed", JSON.stringify({ attempt: attempts, path: claimPath, committed: claim.committed, cbRuns, rowFound: rowFoundCaptured, statusBefore: statusBeforeCaptured, statusAfter: current?.status ?? null, error: detail }));
        throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The status claim did not commit after ${attempts} attempt(s) — the request is untouched and still pending.${detail ? ` Original database error: ${detail.code}: ${detail.message}.` : ""} Try again in a few seconds.`);
    }
    if (verdict.kind === "missing") {
        throw new HttpError(409, "ALREADY_PROCESSED", "Request not found — refresh the panel and retry");
    }
    if (verdict.kind === "processed") {
        throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${verdict.status}`);
    }
    const resumed = verdict.kind === "resume";
    if (resumed) {
        // P141/P144 — an APPROVED row whose settlement/credit never landed is
        // RESUMABLE (prop: transactionRef null; deposit: the credit stamp makes
        // the re-run safe). A failed operation never becomes a silent dead end.
        console.log("[admin.deposits] stage=resume", JSON.stringify({ action, id: id.slice(0, 40), kind: String(current.kind || "deposit") }));
    }
    const isProp = current.kind === "prop";
    if (action === "approve" && isProp) {
        // P135 — prop purchase approval: create the CHALLENGE ACCOUNT with the
        // SAME settlement semantics as the 402pay webhook branch (createAccount
        // with the stored challenge snapshot + purchase XP + partner commission).
        // The wallet is NEVER credited for a prop purchase.
        const ch = current.prop || {};
        // P141 — atomic settlement guard: only ONE concurrent retry may create
        // the account (the loser exits via committed=false). A pass whose
        // createAccount then fails leaves transactionRef null, so the row stays
        // resumable; a pass that succeeded flips transactionRef immediately.
        const settle = await requestRef.transaction((cur2) => {
            if (!cur2 || cur2.transactionRef)
                return undefined;
            return { ...cur2, settlementStartedAt: Date.now() };
        });
        if (!settle.committed) {
            throw new HttpError(409, "ALREADY_PROCESSED", "Settlement already started — refresh to see the account");
        }
        const account = await createAccount(targetUid, ch.label || "CHALLENGE", ch.size, {
            leverage: ch.leverage ?? null,
            rules: ch.rules ?? null,
            challengeTypeId: ch.challengeTypeId ?? null,
            challengeName: ch.challengeName ?? null,
            burnAfterPayout: !!ch.burnAfterPayout,
            kind: ch.kind ?? null,
            profitSplitPct: ch.profitSplitPct ?? null,
        });
        await requestRef.child("transactionRef").set(`prop:${account.id}`);
        if (current.orderId) {
            await db.ref(`orders/${targetUid}/${current.orderId}/status`).set("paid");
            await db.ref(`orders/${targetUid}/${current.orderId}/accountId`).set(account.id);
            await db.ref(`orders/${targetUid}/${current.orderId}/paidAt`).set(Date.now());
        }
        await logLedger({ type: "prop_order", uid: targetUid, priceUsd: current.amount, payWith: "p2p", accountId: account.id, size: ch.size, burnAfterPayout: !!ch.burnAfterPayout });
        const settleXp = propXpForPurchase(ch.size); // P162 — 1.2× purchase XP
        if (settleXp > 0) {
            await grantXpOnce(db, targetUid, "prop_purchase", id, settleXp, Date.now(), (e) => logLedger(e)).catch(() => { });
        }
        await creditPartnerCommission({
            source: "p2p",
            artifactId: id,
            customerUid: targetUid,
            priceUsd: Number(current.amount),
            kind: ch.kind ?? null,
            paymentId: current.orderId || null,
            reference: current.reference || null,
            orderRowId: current.orderId || null,
        }).catch((e) => {
            void logLedger({ type: "partner_commission_error", source: "p2p", paymentId: id, detail: String(e?.message || e).slice(0, 200) });
        });
        await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
            category: "wallet", priority: "important", title: "Purchase approved",
            body: `Your ${ch.label || "challenge"} account is ready — it is now visible in your dashboard.`,
            url: "/dashboard", at: Date.now(), readAt: null,
        }).catch(() => { });
        await db.ref(`supportInbox/${targetUid}`).push({
            uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
            text: `✅ Purchase request ${current.reference || id} APPROVED — your ${ch.label || "challenge"} account has been created and is ready to trade.`,
            at: Date.now(),
        }).catch(() => { });
    }
    else if (action === "approve") {
        // Deposit approval — credit the coins atomically, EXACTLY ONCE (P144):
        // the idempotency stamp lives INSIDE the economy transaction, so the
        // credit and its marker commit atomically — a repeated or resumed
        // approval aborts on the stamp and can never double-credit.
        const stampKey = creditStampKey(id);
        const credit = await db
            .ref(`economy/${targetUid}`)
            .transaction((eco) => {
            if (eco?.credits?.[stampKey])
                return undefined; // already credited — safe no-op
            return {
                ...(eco || { coins: 0, cases: 0 }),
                coins: (eco?.coins || 0) + (current.amount || 0),
                credits: { ...(eco?.credits || {}), [stampKey]: { amount: current.amount || 0, at: Date.now(), by: admin.email || admin.uid } },
                updatedAt: Date.now(),
            };
        });
        // A non-converged credit (credit.error — quota/throttle) is NOT a
        // success: the row stays approved-but-uncredited and RESUMABLE, and the
        // owner gets a retryable 503 instead of a fake "approved" toast.
        if (credit.error) {
            console.log("[admin.deposits] stage=credit-error", JSON.stringify({ id: id.slice(0, 40), detail: String(credit.error?.code || credit.error?.message || credit.error).slice(0, 120) }));
            throw new HttpError(503, "CREDIT_RETRY_EXHAUSTED", "The credit could not be confirmed — it will complete on the next Approve. Try again in a few seconds.");
        }
        if (!credit.committed) {
            // the stamp aborted = the credit had ALREADY landed (a resumed pass
            // reached a credited row) — success, no second credit
            console.log("[admin.deposits] stage=credit-idempotent", JSON.stringify({ id: id.slice(0, 40) }));
        }
        // P134 — notify through BOTH existing channels: the notification center
        // and the support thread the request was submitted from.
        await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
            category: "wallet", priority: "critical", title: "Deposit approved",
            body: `$${current.amount} has been credited to your balance.`,
            url: "/wallet", at: Date.now(), readAt: null,
        }).catch(() => { });
        await db.ref(`supportInbox/${targetUid}`).push({
            uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
            text: `✅ Deposit request ${current.reference || id} APPROVED — $${current.amount} has been credited to your balance.`,
            at: Date.now(),
        }).catch(() => { });
    }
    else {
        // Reject — the claim winner only; the wallet is NEVER touched here.
        await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
            category: "wallet", priority: "important", title: isProp ? "Purchase rejected" : "Deposit rejected",
            body: reason, url: isProp ? "/dashboard" : "/wallet", at: Date.now(), readAt: null,
        }).catch(() => { });
        await db.ref(`supportInbox/${targetUid}`).push({
            uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
            text: `❌ ${isProp ? "Purchase" : "Deposit"} request ${current.reference || id} REJECTED — reason: ${reason}. If you believe this is a mistake, reply here.`,
            at: Date.now(),
        }).catch(() => { });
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
    console.log("[admin.deposits] stage=done", JSON.stringify({ action, id: id.slice(0, 40), attempt: attempts, credited: action === "approve" && !isProp, ledgerLogged: true, statusBefore }));
    res.status(200).json({ ok: true, status: action });
});
function safeParse(raw) {
    try {
        return JSON.parse(raw);
    }
    catch {
        return {};
    }
}
// P145 — the ORIGINAL database error, verbatim: code + message + stack-head.
// Stage logs and the 503 body must carry the REAL failure, not a generic
// "database throttled" substitute (the owner reviews these verbatim).
function dbErrDetail(e) {
    return {
        code: String(e?.code || e?.name || "unknown").slice(0, 60),
        message: String(e?.message || e).slice(0, 240),
        stack: String(e?.stack || "").split("\n").slice(0, 4).join(" | ").slice(0, 400),
    };
}
