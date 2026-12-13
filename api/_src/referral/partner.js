/**
 * PHASE 101 — Partner Program, user-facing actions (dispatched from
 * /api/referral?action=partner-*; same serverless function — Vercel Hobby
 * allows only 12 functions, so the partner surface merges into the referral
 * dispatcher, the domain where its attribution already lives).
 *
 *   partner-info     GET  — the caller's partner record: application status,
 *                       approved partners get code + referral link + stats
 *                       (clicks / registered / purchases) + balances (with
 *                       the 72h lazy pending→available promotion) + commission
 *                       history (last 50, no customer PII) + withdrawals.
 *   partner-apply    POST — the application form (validated server-side by
 *                       partner-core). Duplicate applications → 409. A
 *                       rejected application can be re-submitted only after
 *                       the owner clears the re-apply block.
 *   partner-withdraw POST — reserve Available balance atomically (≥ $10,
 *                       the production minimum), pending owner approval.
 *                       Reject returns the reserve exactly once; paid records
 *                       into the ledger. Same rails as the wallet payouts.
 *   partner-click    GET/POST (PUBLIC) — aggregate click counter per code.
 */
import { rtdb, HttpError, logLedger, assertPost } from "../lib/firebase.ts";
import { MIN_WITHDRAW } from "../wallet/withdraw.ts";
import { PARTNER_MIN_WITHDRAW_USD, validateApplication, ATTRIBUTION_WINDOW_MS, } from "../lib/partner-core.ts";
import { promotePartnerPending } from "../lib/partner-ledger.ts";
function safeParse(raw) {
    try {
        return typeof raw === "string" ? JSON.parse(raw) : raw || {};
    }
    catch {
        return {};
    }
}
const METHODS = {
    crypto: "Crypto (USDT TRC20)",
    crypto_bep20: "Crypto (USDT BEP20)",
    card: "Card (Visa/Mastercard)",
};
const CODE_RE = /^[A-Z0-9]{4,10}$/;
/** Public click recorder — aggregate only, never PII, never blocking. */
export async function recordPartnerClick(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const body = safeParse(req.body);
    const code = String(body?.code || url.searchParams.get("code") || "").trim().toUpperCase();
    if (!CODE_RE.test(code))
        return res.status(200).json({ ok: false });
    // only count clicks for codes that actually belong to someone
    const owner = (await rtdb().ref(`refCodes/${code}`).get()).val();
    if (!owner)
        return res.status(200).json({ ok: false });
    const now = Date.now();
    await rtdb().ref(`partnerClicks/${code}`).transaction((cur) => ({
        count: (Number(cur?.count) || 0) + 1,
        lastAt: now,
        ownerUid: String(owner), // server-side fact — the client can never set it
    }));
    return res.status(200).json({ ok: true });
}
/** GET partner-info — the caller's own partner state (never another uid's). */
export async function partnerInfo(_req, res, user) {
    const db = rtdb();
    const partner = (await db.ref(`partners/${user.uid}`).get()).val();
    // approved partners get their balance promoted (pending → available after 72h)
    if (partner?.status === "approved") {
        await promotePartnerPending(user.uid).catch(() => { });
    }
    const fresh = ((await db.ref(`partners/${user.uid}`).get()).val() || {});
    const codeNode = (await db.ref(`referrals/${user.uid}/code`).get()).val();
    // registered users = the referral chain's own counter (incremented at the
    // atomic referredBy claim — the same attribution commissions ride on)
    const referredCount = (await db.ref(`referrals/${user.uid}/count`).get()).val();
    const commissions = [];
    if (partner?.status === "approved") {
        const snap = await db.ref("partnerCommissions").orderByChild("partnerUid").equalTo(user.uid).limitToLast(50).get().catch(() => null);
        const rows = (snap?.val() || {});
        for (const row of Object.values(rows).sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0))) {
            commissions.push({
                // NO customer PII — the partner sees the purchase facts only
                createdAt: row.createdAt,
                kind: row.kind ?? null,
                priceUsd: row.priceUsd,
                pct: row.pct,
                amountUsd: row.amountUsd,
                status: row.status,
                currency: row.currency ?? "USD",
            });
        }
    }
    const withdrawals = [];
    if (partner?.status === "approved") {
        const snap = await db.ref(`partnerWithdrawals/${user.uid}`).get().catch(() => null);
        const rows = (snap?.val() || {});
        for (const [id, row] of Object.entries(rows)) {
            withdrawals.push({ id, amount: row.amount, method: row.method, methodLabel: row.methodLabel, status: row.status, at: row.at, reviewedAt: row.reviewedAt ?? null });
        }
        withdrawals.sort((a, b) => b.at - a.at);
    }
    const approved = fresh.status === "approved";
    return res.status(200).json({
        ok: true,
        status: fresh.status ?? null,
        application: fresh.status ? {
            name: fresh.name, country: fresh.country, channels: fresh.channels ?? [],
            description: fresh.description, appliedAt: fresh.appliedAt,
            reviewedAt: fresh.reviewedAt ?? null, rejectionReason: fresh.rejectionReason ?? null,
            canReapply: fresh.status === "rejected" && fresh.allowReapply === true,
        } : null,
        // the permanent referral link exists for every account (refCodes-backed,
        // collision-free); only APPROVED partners may DISPLAY or monetize it
        referralCode: approved ? String(codeNode || "") : null,
        referralLink: approved && codeNode ? `https://inspiretrade.site/?ref=${String(codeNode)}` : null,
        commissionPct: 7,
        stats: approved ? {
            clicks: Number(fresh.counters?.clicks) || 0,
            registered: Math.max(Number(fresh.counters?.registered) || 0, Number(referredCount) || 0),
            purchases: Number(fresh.counters?.purchases) || 0,
        } : null,
        balances: approved ? {
            pending: Number(fresh.balances?.pending) || 0,
            available: Number(fresh.balances?.available) || 0,
            paid: Number(fresh.balances?.paid) || 0,
            reversed: Number(fresh.balances?.reversed) || 0,
            total: Math.round(((Number(fresh.balances?.pending) || 0) + (Number(fresh.balances?.available) || 0) + (Number(fresh.balances?.paid) || 0) + (Number(fresh.balances?.reversed) || 0)) * 100) / 100,
        } : null,
        minWithdrawUsd: PARTNER_MIN_WITHDRAW_USD,
        commissions,
        withdrawals,
    });
}
/** POST partner-apply — validated application; duplicates refused. */
export async function partnerApply(req, res, user) {
    await assertPost(req);
    const db = rtdb();
    const body = safeParse(req.body);
    const existing = (await db.ref(`partners/${user.uid}`).get()).val();
    if (existing?.status === "pending" || existing?.status === "approved" || existing?.status === "suspended") {
        throw new HttpError(409, "ALREADY_APPLIED", "You have already applied — your application is being reviewed");
    }
    if (existing?.status === "rejected" && existing?.allowReapply !== true) {
        throw new HttpError(403, "REAPPLY_BLOCKED", "Your application was declined — ask the owner to allow a new application");
    }
    const parsed = validateApplication(body);
    if (!parsed.ok)
        throw new HttpError(400, parsed.error, parsed.message);
    const now = Date.now();
    const application = {
        ...parsed.value,
        uid: user.uid, // server-side fact — the client can never set it
        status: "pending",
        appliedAt: now,
        reviewedAt: null,
        rejectionReason: null,
    };
    const tx = await db.ref(`partners/${user.uid}`).transaction((cur) => {
        // re-apply keeps the reviewed history of the previous attempt (audit trail)
        if (cur?.status === "pending" || cur?.status === "approved" || cur?.status === "suspended")
            return cur;
        const prev = cur?.status === "rejected" ? { previousApplication: { status: "rejected", reviewedAt: cur.reviewedAt, rejectionReason: cur.rejectionReason ?? null } } : {};
        return { ...(cur || {}), ...prev, ...application, allowReapply: null };
    });
    const after = tx?.snapshot?.val?.() || null;
    if (!tx.committed || after?.appliedAt !== now) {
        throw new HttpError(409, "ALREADY_APPLIED", "You have already applied");
    }
    await logLedger({ type: "partner_application", uid: user.uid, channels: parsed.value.channels.length });
    return res.status(200).json({ ok: true, status: "pending" });
}
/** POST partner-withdraw — atomically reserve Available balance.
 *  P120 — accepts an injected db handle so the behavioral tests can drive the
 *  REAL withdrawal path (production passes nothing and uses rtdb()). */
export async function partnerWithdraw(req, res, user, dbOverride) {
    await assertPost(req);
    const db = dbOverride ?? rtdb();
    const partner = (await db.ref(`partners/${user.uid}`).get()).val();
    if (partner?.status !== "approved") {
        throw new HttpError(403, "NOT_A_PARTNER", "Partner program membership required");
    }
    const body = safeParse(req.body);
    const amount = Math.round(Number(body?.amount) * 100) / 100;
    const method = String(body?.method || "crypto");
    const details = String(body?.details || "").trim().slice(0, 200);
    if (!METHODS[method])
        throw new HttpError(400, "INVALID_METHOD", "Choose a payout method: USDT TRC20, USDT BEP20 or Card");
    if (!Number.isFinite(amount) || amount < Math.max(MIN_WITHDRAW, PARTNER_MIN_WITHDRAW_USD)) {
        throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum withdrawal is $${Math.max(MIN_WITHDRAW, PARTNER_MIN_WITHDRAW_USD)} (USD)`);
    }
    if (!details)
        throw new HttpError(400, "MISSING_DETAILS", "Provide payout details (wallet address or card number)");
    // ATOMIC reserve: the available balance is debited in the same transaction
    // that validates it — concurrent requests can never over-withdraw.
    // P119 — never return undefined (the firebase-admin gotcha documented in
    // lib/firebase.ts): a fresh function instance runs the first speculative
    // pass with a LOCALLY-NULL cache, so the old `return;` (undefined) aborted
    // instantly WITHOUT consulting the server — a withdrawal failed with
    // INSUFFICIENT_AVAILABLE even when the server balance was sufficient.
    // Returning the unchanged value forces the server round, which re-runs this
    // fn against the REAL balances: sufficient → commits, insufficient → honest
    // unchanged-abort detected by the withdrawToken check below.
    const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const tx = await db.ref(`partners/${user.uid}/balances`).transaction((cur) => {
        const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...(cur || {}) };
        if (Math.round(b.available * 100) / 100 < amount)
            return cur ?? b; // unchanged-value → honest abort on the server round
        return { ...b, available: Math.round((b.available - amount) * 100) / 100, withdrawToken: token };
    });
    const after = tx?.snapshot?.val?.() || null;
    if (!tx.committed || after?.withdrawToken !== token) {
        throw new HttpError(400, "INSUFFICIENT_AVAILABLE", "Not enough available commission for this withdrawal");
    }
    const requestRef = db.ref(`partnerWithdrawals/${user.uid}`).push();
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
    await logLedger({ type: "partner_withdraw_request", uid: user.uid, amount, method, requestId: requestRef.key });
    return res.status(200).json({ ok: true, request });
}
export { ATTRIBUTION_WINDOW_MS };
