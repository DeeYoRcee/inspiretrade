/**
 * Prop-firm administration — challenge templates, account assignment,
 * monitoring, suspension and resets.
 *
 * Every function here runs with the Admin SDK behind `requireAdmin` (see
 * trading/index.ts routes); clients have zero direct Firestore access and
 * every admin mutation is recorded in the immutable `propAudit` collection.
 */
import { HttpError, firestore, rtdb, indexReadyError } from "../lib/firebase";
import { computeMetrics } from "../../../shared/trading-engine";
import { transitionPayout, PROP_PAYOUT_STATES } from "../../../shared/prop-payout-core";
import { sendPayoutEmail } from "../lib/mail";
import { getQuotes } from "./prices";
import * as store from "./store";
const challengeTypesCol = () => firestore().collection("challengeTypes");
const auditCol = () => firestore().collection("propAudit");
// P142 — audit-read TTL cache (30s): the audit VIEWER is read-only display
// data; one bounded query (≤300, default 100) per window instead of one per
// mount / window-focus / retry storm. writeAudit invalidates on append, so
// the log stays truthful after every audited action.
const AUDIT_TTL_MS = 30000;
let auditCache = null;
const payoutCol = (uid, aid) => firestore().collection("users").doc(uid).collection("accounts").doc(aid).collection("payouts");
const payoutMirror = (pid) => rtdb().ref(`propPayoutIndex/${pid}`);
/** keep the admin mirror row in sync with the authoritative payout doc */
async function mirrorPayout(payout) {
    await payoutMirror(payout.id).set({
        pid: payout.id, uid: payout.uid, aid: payout.aid,
        status: payout.status, amountUsd: payout.amountUsd, kind: payout.kind,
        reference: payout.reference ?? null, note: payout.note ?? null,
        createdAt: payout.createdAt, updatedAt: payout.updatedAt, paidAt: payout.paidAt,
    }).catch(() => { });
}
const settingsDoc = () => firestore().collection("settings").doc("leaderboard");
export const ALLOWED_LEVERAGES = [10, 20, 30, 50, 100, 200, 500];
const clampPct = (v, lo, hi) => {
    const n = Number(v);
    if (v == null || v === "" || !Number.isFinite(n))
        return null;
    return Math.min(hi, Math.max(lo, n));
};
/** Sanitize an admin-supplied challenge template (all inputs untrusted). */
export function sanitizeChallengeType(raw) {
    const size = Math.round(Number(raw.size));
    if (!Number.isFinite(size) || ![5000, 10000, 25000, 50000, 100000, 200000].includes(size)) {
        throw new HttpError(400, "BAD_SIZE", "Account size must be one of $5,000 / $10,000 / $25,000 / $50,000 / $100,000 / $200,000");
    }
    const name = String(raw.name || "").trim().slice(0, 60);
    if (name.length < 2)
        throw new HttpError(400, "BAD_NAME", "Challenge name must be at least 2 characters");
    const leverageRaw = Number(raw.leverage);
    const type = {
        name,
        size,
        profitTargetPct: clampPct(raw.profitTargetPct, 0.5, 100),
        dailyLossLimitPct: clampPct(raw.dailyLossLimitPct, 0.5, 50),
        maxDrawdownPct: clampPct(raw.maxDrawdownPct, 0.5, 50),
        minTradingDays: Math.min(60, Math.max(0, Math.floor(Number(raw.minTradingDays) || 0))),
        maxTradingDays: clampPct(raw.maxTradingDays, 0, 365),
        maxLotsPerOrder: clampPct(raw.maxLotsPerOrder, 0.01, 100),
        maxLotsTotal: clampPct(raw.maxLotsTotal, 0.01, 100),
        maxOpenPositions: raw.maxOpenPositions == null || raw.maxOpenPositions === ""
            ? null
            : Math.min(30, Math.max(1, Math.floor(Number(raw.maxOpenPositions) || 1))),
        leverage: ALLOWED_LEVERAGES.includes(leverageRaw) ? leverageRaw : 100,
        // P75 — admin-pinned price (USD); null falls back to the shared price table
        priceUsd: raw.priceUsd == null || raw.priceUsd === ""
            ? null
            : Math.min(100000, Math.max(1, Math.round(Number(raw.priceUsd) * 100) / 100)),
        active: raw.active === undefined ? true : !!raw.active,
        description: String(raw.description || "").slice(0, 400),
    };
    if (type.profitTargetPct == null && type.dailyLossLimitPct == null && type.maxDrawdownPct == null) {
        throw new HttpError(400, "BAD_RULES", "A challenge needs at least a profit target or a drawdown limit");
    }
    return type;
}
// P159B — the catalog is read on every Prop Firm page visit; cache it for
// 60s per warm instance (same pattern as getPlatformSettings). Owner saves
// and deletes drop the cache so the NEXT call is authoritative immediately;
// other instances converge within the TTL. Checkout prices remain safe —
// order pricing is computed server-side per purchase, never from this cache.
const TYPES_CACHE_MS = 60000;
let typesCache = null;
export async function listChallengeTypes(activeOnly = false) {
    if (typesCache && typesCache.activeOnly === activeOnly && Date.now() - typesCache.at < TYPES_CACHE_MS) {
        return typesCache.rows;
    }
    const snap = await challengeTypesCol().get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    rows.sort((a, b) => a.size - b.size || a.name.localeCompare(b.name));
    typesCache = { at: Date.now(), activeOnly, rows };
    return activeOnly ? rows.filter((r) => r.active !== false) : rows;
}
export async function saveChallengeType(body, admin) {
    const type = sanitizeChallengeType(body);
    const now = Date.now();
    let id = String(body.id || "").trim();
    if (id) {
        const ref = challengeTypesCol().doc(id);
        const snap = await ref.get();
        if (!snap.exists)
            throw new HttpError(404, "NO_CHALLENGE_TYPE", "Challenge type not found");
        await ref.update({ ...type, updatedAt: now });
    }
    else {
        const ref = await challengeTypesCol().add({ ...type, createdAt: now, updatedAt: now });
        id = ref.id;
    }
    typesCache = null; // P159B — the next catalog read is authoritative
    await writeAudit(admin, "challenge_type_save", { challengeTypeId: id, name: type.name, size: type.size });
    return { id, ...type };
}
export async function deleteChallengeType(id, admin) {
    const ref = challengeTypesCol().doc(String(id || "").trim());
    const snap = await ref.get();
    if (!snap.exists)
        throw new HttpError(404, "NO_CHALLENGE_TYPE", "Challenge type not found");
    await ref.delete();
    typesCache = null; // P159B — the next catalog read is authoritative
    await writeAudit(admin, "challenge_type_delete", { challengeTypeId: id, name: snap.data()?.name });
    return { ok: true };
}
// ---------------------------------------------------------------------------
// Assignment
// ---------------------------------------------------------------------------
/** Resolve an admin-supplied target to a uid (direct uid or @username). */
async function resolveTargetUid(body) {
    const uid = String(body.uid || "").trim();
    if (uid)
        return uid;
    const username = String(body.username || body.target || "").trim().toLowerCase().replace(/^@/, "");
    if (!username)
        throw new HttpError(400, "MISSING_TARGET", "Provide a uid or username");
    const resolved = (await rtdb().ref(`usernames/${username}`).once("value")).val();
    if (typeof resolved !== "string" || !resolved) {
        throw new HttpError(404, "USER_NOT_FOUND", `No user with username "${username}"`);
    }
    return resolved;
}
/** Build the account's PropRules from a sanitized template. */
function rulesFromTemplate(t) {
    return {
        dailyLossLimitPct: t.dailyLossLimitPct ?? null,
        maxDrawdownPct: t.maxDrawdownPct ?? null,
        profitTargetPct: t.profitTargetPct ?? null,
        minTradingDays: t.minTradingDays || 0,
        maxLotsTotal: t.maxLotsTotal ?? null,
        maxLotsPerOrder: t.maxLotsPerOrder ?? null,
        maxOpenPositions: t.maxOpenPositions ?? null,
        maxTradingDays: t.maxTradingDays ?? null,
    };
}
export async function assignChallengeAccount(admin, body) {
    const uid = await resolveTargetUid(body);
    const typeId = String(body.typeId || "").trim();
    const snap = await challengeTypesCol().doc(typeId).get();
    if (!snap.exists)
        throw new HttpError(404, "NO_CHALLENGE_TYPE", "Challenge type not found");
    const t = { id: snap.id, ...snap.data() };
    if (t.active === false)
        throw new HttpError(409, "CHALLENGE_INACTIVE", "This challenge type is deactivated");
    const account = await store.createAccount(uid, t.name.slice(0, 32), t.size, {
        leverage: t.leverage,
        rules: rulesFromTemplate(t),
        challengeTypeId: t.id,
        challengeName: t.name,
    });
    await writeAudit(admin, "account_assign", { uid, aid: account.id, challengeTypeId: t.id, name: t.name, size: t.size });
    return { uid, account };
}
/** @username map (username → uid), inverted for display names. */
async function traderNames() {
    try {
        const snap = await rtdb().ref("usernames").once("value");
        const map = (snap.val() || {});
        const out = {};
        for (const [name, uid] of Object.entries(map))
            if (typeof uid === "string")
                out[uid] = name;
        return out;
    }
    catch {
        return {};
    }
}
export async function listAllChallengeAccounts(status) {
    // P98.6: a missing/building COLLECTION_GROUP index is a clean 503, not a ledgered 500
    const snap = await firestore()
        .collectionGroup("accounts")
        .where("type", "==", "CHALLENGE")
        .limit(300)
        .get()
        .catch((e) => {
        throw indexReadyError(e);
    });
    const names = await traderNames();
    const rows = [];
    for (const doc of snap.docs) {
        const uid = doc.ref.parent.parent?.id;
        if (!uid)
            continue;
        const a = doc.data() || {};
        const startingBalance = Number(a.startingBalance) || 0;
        const balance = Number(a.balance) || 0;
        const row = {
            uid,
            aid: doc.id,
            label: a.label || "CHALLENGE",
            challengeName: a.challengeName ?? null,
            challengeTypeId: a.challengeTypeId ?? null,
            balance,
            startingBalance,
            profitPct: startingBalance > 0 ? Math.round(((balance - startingBalance) / startingBalance) * 10000) / 100 : 0,
            status: (a.status || "active"),
            adminSuspended: !!a.adminSuspended,
            failedReason: a.failedReason ?? null,
            stats: a.stats || { totalTrades: 0, wins: 0, losses: 0 },
            tradingDays: Object.keys(a.tradingDays || {}).length,
            startedAt: a.startedAt ?? a.createdAt ?? null,
            payoutSettled: !!a.payoutSettled,
            payoutRequest: a.payoutRequest ?? null,
            createdAt: a.createdAt || 0,
            traderName: names[uid] ? `@${names[uid]}` : `trader ${uid.slice(0, 6)}`,
        };
        if (status && status !== "all") {
            const wanted = status === "suspended" ? row.adminSuspended : row.status === status && !row.adminSuspended;
            if (!wanted)
                continue;
        }
        rows.push(row);
    }
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
}
export async function accountDetail(uid, aid) {
    const db = firestore();
    const accRef = db.collection("users").doc(uid).collection("accounts").doc(aid);
    const [accSnap, posSnap, ordSnap, tradeSnap] = await Promise.all([
        accRef.get(),
        accRef.collection("positions").get(),
        accRef.collection("orders").get(),
        accRef.collection("trades").orderBy("closedAt", "desc").limit(50).get(),
    ]);
    if (!accSnap.exists)
        throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const account = accSnap.data() || {};
    const positions = posSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const orders = ordSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const trades = tradeSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const symbols = [...new Set([...positions.map((p) => p.symbol), ...orders.map((o) => o.symbol)])];
    const quotes = symbols.length ? await getQuotes(symbols) : {};
    const prices = {};
    for (const [sym, q] of Object.entries(quotes))
        prices[sym] = q.mid;
    const metrics = computeMetrics(Number(account.balance) || 0, positions, quotes, prices, Number(account.leverage) || 100);
    const names = await traderNames();
    return {
        uid,
        aid,
        traderName: names[uid] ? `@${names[uid]}` : `trader ${uid.slice(0, 6)}`,
        account: {
            label: account.label,
            type: account.type,
            challengeName: account.challengeName ?? null,
            challengeTypeId: account.challengeTypeId ?? null,
            balance: account.balance,
            startingBalance: account.startingBalance,
            leverage: account.leverage,
            status: account.status || "active",
            adminSuspended: !!account.adminSuspended,
            rules: account.rules ?? null,
            failedReason: account.failedReason ?? null,
            startedAt: account.startedAt ?? account.createdAt ?? null,
            createdAt: account.createdAt,
            peakEquity: account.peakEquity ?? account.balance,
            tradingDays: Object.keys(account.tradingDays || {}).length,
            stats: account.stats || { totalTrades: 0, wins: 0, losses: 0 },
            dayStart: account.dayStart || {},
        },
        positions,
        orders,
        trades,
        metrics,
    };
}
// ---------------------------------------------------------------------------
// Account state — suspend / reactivate / force reset
// ---------------------------------------------------------------------------
export async function setAccountState(admin, body) {
    const uid = String(body.uid || "").trim();
    const aid = String(body.aid || "").trim();
    const action = String(body.action || "");
    if (!uid || !aid)
        throw new HttpError(400, "BAD_TARGET", "uid and aid are required");
    const accRef = firestore().collection("users").doc(uid).collection("accounts").doc(aid);
    const snap = await accRef.get();
    if (!snap.exists)
        throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const acc = snap.data() || {};
    if (action === "suspend") {
        await accRef.update({ adminSuspended: true, suspendedAt: Date.now() });
        await writeAudit(admin, "account_suspend", { uid, aid, challengeName: acc.challengeName ?? null });
        return { ok: true, adminSuspended: true };
    }
    if (action === "reactivate") {
        if (acc.status === "failed") {
            throw new HttpError(409, "ACCOUNT_FAILED", "A failed challenge can only be restored via Reset");
        }
        await accRef.update({ adminSuspended: false, suspendedAt: null });
        await writeAudit(admin, "account_reactivate", { uid, aid });
        return { ok: true, adminSuspended: false };
    }
    if (action === "reset") {
        // authorized reset: close the whole book, cancel pendings, wipe the attempt
        const closeResult = await store.closeAll(uid, aid).catch((e) => {
            if (String(e?.message || "").includes("No executable price"))
                throw e;
            return null; // nothing open / already flat
        });
        await store.resetAccount(uid, aid);
        await writeAudit(admin, "account_reset", { uid, aid, closed: Array.isArray(closeResult?.closed) ? closeResult.closed.length : 0 });
        return { ok: true, reset: true };
    }
    throw new HttpError(400, "BAD_ACTION", "action must be suspend | reactivate | reset");
}
// ---------------------------------------------------------------------------
// Audit log (immutable — only the Admin SDK writes here)
// ---------------------------------------------------------------------------
export async function writeAudit(admin, action, details = {}) {
    try {
        await auditCol().add({
            at: Date.now(),
            by: admin.email || admin.uid,
            byUid: admin.uid,
            action,
            ...details,
        });
        auditCache = null; // P142 — appended rows are visible on the next read
    }
    catch (e) {
        console.error("[admin] audit write failed", e);
    }
}
export async function listAudit(filter = {}, limit = 100) {
    const cacheKey = JSON.stringify(filter) + "|" + limit;
    if (auditCache && auditCache.key === cacheKey && Date.now() - auditCache.at < AUDIT_TTL_MS) {
        return auditCache.rows;
    }
    let q = auditCol();
    if (filter.uid)
        q = q.where("uid", "==", filter.uid);
    if (filter.aid)
        q = q.where("aid", "==", filter.aid);
    const snap = await q.limit(Math.min(300, Math.max(1, limit))).get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    rows.sort((a, b) => (b.at || 0) - (a.at || 0));
    const page = rows.slice(0, limit);
    auditCache = { key: cacheKey, at: Date.now(), rows: page };
    return page;
}
// ---------------------------------------------------------------------------
// Leaderboard settings
// ---------------------------------------------------------------------------
export async function setLeaderboardEnabled(enabled, admin) {
    await settingsDoc().set({ enabled: !!enabled, updatedAt: Date.now(), updatedBy: admin.email || admin.uid });
    await writeAudit(admin, "leaderboard_toggle", { enabled: !!enabled });
    return { enabled: !!enabled };
}
export async function getLeaderboardEnabled() {
    try {
        const snap = await settingsDoc().get();
        return snap.exists ? snap.data()?.enabled !== false : true;
    }
    catch {
        return true;
    }
}
/**
 * P75 PART 7 — payout settlement (manual, owner-reviewed; nothing pays out
 * automatically). If the account was purchased with burn-after-payout YES the
 * account is PERMANENTLY terminated (status payout_burned — records, audit
 * and history are kept, never deleted); with NO it stays active under the
 * same rules and limits.
 */
export async function payoutSettle(admin, body) {
    const uid = String(body.uid || "").trim();
    const aid = String(body.aid || "").trim();
    if (!uid || !aid)
        throw new HttpError(400, "BAD_TARGET", "uid and aid are required");
    const accRef = firestore().collection("users").doc(uid).collection("accounts").doc(aid);
    const snap = await accRef.get();
    if (!snap.exists)
        throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const acc = snap.data() || {};
    if (acc.payoutSettled)
        throw new HttpError(409, "ALREADY_SETTLED", "This payout was already settled");
    const burn = !!acc.burnAfterPayout;
    await accRef.update({
        payoutSettled: true,
        payoutSettledAt: Date.now(),
        payoutSettledBy: admin.email || admin.uid,
        payoutNote: String(body.note || "").slice(0, 300) || null,
        ...(burn ? { status: "payout_burned", burnedAt: Date.now() } : {}),
    });
    await writeAudit(admin, "payout_settle", { uid, aid, burn, challengeName: acc.challengeName ?? null, note: body.note ?? null });
    return { ok: true, burn, status: burn ? "payout_burned" : "active" };
}
// ---------------------------------------------------------------------------
// PHASE 91 — prop payout management. The mirror (RTDB propPayoutIndex) is a
// LIST surface only; every mutation re-reads the authoritative Firestore
// payout doc inside a transaction and drives it through the shared pure
// reducer (transitionPayout), so double payments and illegal transitions are
// impossible by construction.
// ---------------------------------------------------------------------------
const PAYOUT_MIRROR_STATUSES = ["all", ...PROP_PAYOUT_STATES];
export async function listPayouts(status) {
    const want = PAYOUT_MIRROR_STATUSES.includes(String(status)) ? String(status) : "all";
    const snap = await rtdb().ref("propPayoutIndex").get();
    const rows = [];
    snap.forEach((c) => {
        const v = c.val();
        if (!v?.pid)
            return;
        if (want !== "all" && v.status !== want)
            return;
        rows.push({
            id: String(v.pid), uid: String(v.uid), aid: String(v.aid),
            status: (["pending", "approved", "paid", "rejected", "cancelled"].includes(v.status) ? v.status : "pending"),
            amountUsd: Number(v.amountUsd) || 0,
            kind: v.kind ?? null,
            snapshot: v.snapshot || null,
            requestId: v.requestId ?? null,
            reference: v.reference ?? null,
            note: v.note ?? null,
            createdAt: Number(v.createdAt) || 0,
            updatedAt: Number(v.updatedAt) || 0,
            paidAt: v.paidAt ?? null,
            history: Array.isArray(v.history) ? v.history : [],
        });
    });
    rows.sort((a, b) => {
        // pending first (oldest top), then the rest newest-first
        const p = (x) => (x.status === "pending" || x.status === "approved" ? 0 : 1);
        if (p(a) !== p(b))
            return p(a) - p(b);
        return p(a) === 0 ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
    });
    return rows;
}
async function payoutTransition(admin, body, to, opts = {}) {
    const uid = String(body.uid || "").trim();
    const aid = String(body.aid || "").trim();
    const pid = String(body.pid || "").trim();
    if (!uid || !aid || !pid)
        throw new HttpError(400, "BAD_TARGET", "uid, aid and pid are required");
    const now = Date.now();
    const result = await firestore().runTransaction(async (tx) => {
        const ref = payoutCol(uid, aid).doc(pid);
        const snap = await tx.get(ref);
        if (!snap.exists)
            throw new HttpError(404, "NO_PAYOUT", "Payout not found");
        const payout = snap.data();
        const accRef = firestore().collection("users").doc(uid).collection("accounts").doc(aid);
        const accSnap = await tx.get(accRef);
        const account = (accSnap.data() || {});
        const res = transitionPayout(payout, to, {
            by: admin.email || admin.uid, now,
            reference: opts.reference ?? null, note: opts.note ?? null,
            account: account,
        });
        if (!res.ok)
            throw new HttpError(409, res.error || "BAD_TRANSITION", to === "paid" ? "This payout was already paid or cannot be paid." : "Illegal transition");
        tx.set(ref, res.payout);
        if (res.accountPatch)
            tx.update(accRef, res.accountPatch);
        return res;
    });
    await mirrorPayout(result.payout).catch(() => { });
    // P93 — status email + certificate sync (fire-and-forget; never blocks the
    // transition, failures leave the outbox row retryable)
    {
        const np = result.payout;
        const kl2 = np.kind === "instant" ? "Instant" : np.kind === "1step" ? "1-Step" : np.kind === "2step" ? "2-Step" : "Custom";
        const kind2 = to === "approved" ? "payout_approved" : to === "rejected" ? "payout_rejected" : to === "paid" ? "payout_paid" : null;
        if (kind2) {
            void sendPayoutEmail(kind2, {
                uid: np.uid, pid: np.id, kindLabel: kl2,
                accountSizeUsd: np.snapshot?.startingBalance ?? 0,
                amountUsd: np.amountUsd, reference: np.reference ?? null,
                status: to === "approved" ? "Approved" : to === "rejected" ? "Rejected" : "Paid",
                createdAt: np.createdAt,
            }, "", "").catch(() => { });
            firestore().collection("payoutCertificates").doc(np.uid).collection("certs").doc(np.id)
                .set({ status: to === "approved" ? "Approved" : to === "rejected" ? "Rejected" : "Paid", paidAt: np.paidAt ?? null, reference: np.reference ?? null, updatedAt: Date.now() }, { merge: true })
                .catch(() => { });
        }
    }
    await writeAudit(admin, `payout_${to}`, { uid, aid, pid, amountUsd: result.payout.amountUsd, reference: opts.reference ?? null, note: opts.note ?? null });
    return { ok: true, payout: result.payout, accountPatch: result.accountPatch ?? null };
}
export async function payoutApprove(admin, body) {
    return payoutTransition(admin, body, "approved", { note: body?.note ?? null });
}
export async function payoutReject(admin, body) {
    if (body?.note == null || !String(body.note).trim()) {
        throw new HttpError(400, "NOTE_REQUIRED", "A rejection note is required so the trader knows why");
    }
    return payoutTransition(admin, body, "rejected", { note: String(body.note).slice(0, 300) });
}
export async function payoutMarkPaid(admin, body) {
    // ONLY a verified external transfer allows "paid": the reference is the
    // operator's recorded transaction id; idempotency is enforced by the
    // reducer (paid → paid = ALREADY_PAID) and the paid ledger row is immutable.
    return payoutTransition(admin, body, "paid", {
        reference: body?.reference ?? null,
        note: body?.note ?? null,
    });
}
