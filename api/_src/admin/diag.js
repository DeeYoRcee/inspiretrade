/**
 * /api/admin?action=diag   (ANY authenticated user — deliberately NOT gated
 * by requireAdmin)
 *
 * PHASE 98.2 — self-diagnosis for the admin gate itself. Every owner panel
 * action (and the exclusive CEO frame card) resolves through getAdminRole:
 * RTDB adminRoles/{uid} first, then the ADMIN_EMAILS env bootstrap. When that
 * resolution returns null the whole panel 403s with the generic "Something
 * went wrong" toast — and a diag gated behind requireAdmin would 403 too,
 * exactly when it is needed. This handler therefore only requires a valid
 * Firebase token and reports the CALLER'S OWN gate state, so the panel shows
 * WHY the role is missing (env lost during an edit, admins flag absent,
 * RTDB down) instead of a dead end.
 *
 * Returns (read-only, bounded, nothing secret):
 *   you  — uid/email, resolved role, admins/{uid} flag, whether ADMIN_EMAILS
 *          is configured at all, whether THIS email is listed / is the first
 *          (super_admin bootstrap) entry, RTDB read health
 *   unexpected — newest 20 api_unexpected_error ledger rows (P82 writer)
 *   ledgerTypes — type histogram of the last 200 ledger rows
 */
import { handle, requireUser, rtdb } from "../lib/firebase";
import { resolveRoleFrom } from "../../../shared/owner.ts";
export default handle(async (req, res) => {
    const user = await requireUser(req);
    const db = rtdb();
    // --- caller introspection (every field below is about the CALLER only) ---
    let role = null;
    let adminsFlag = false;
    let rtdbOk = true;
    try {
        role = (await db.ref(`adminRoles/${user.uid}`).once("value")).val() ?? null;
    }
    catch {
        rtdbOk = false;
    }
    try {
        adminsFlag = (await db.ref(`admins/${user.uid}`).once("value")).val() === true;
    }
    catch {
        rtdbOk = false;
    }
    const email = String(user.email || "").toLowerCase();
    const envList = String(process.env.ADMIN_EMAILS || "")
        .toLowerCase()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    const adminEmailsConfigured = envList.length > 0;
    const emailListedInEnv = !!email && envList.includes(email);
    const isFirstEnvEmail = emailListedInEnv && envList[0] === email;
    // P98.6 — the role the ACTUAL gate resolves for this caller (unified
    // precedence: adminRoles → owner bootstrap → admins flag → ADMIN_EMAILS)
    const resolvedRole = resolveRoleFrom(user.uid, email, { rtdbRole: role, adminsFlag, adminEmails: process.env.ADMIN_EMAILS || "" });
    // --- bounded ledger read (P82 unexpected-error log + type histogram) ---
    const unexpected = [];
    const types = {};
    try {
        const snap = await db.ref("ledger").limitToLast(200).once("value");
        const all = (snap.val() || {});
        for (const row of Object.values(all)) {
            const t = String(row?.type || "unknown");
            types[t] = (types[t] || 0) + 1;
            if (t === "api_unexpected_error" || t === "quota_blocked") {
                unexpected.push({
                    path: row?.path ?? null,
                    message: row?.message ?? null,
                    stack: row?.stack ?? null,
                    at: Number(row?.at) || null,
                });
            }
        }
        unexpected.sort((a, b) => (b.at || 0) - (a.at || 0));
    }
    catch {
        rtdbOk = false;
    }
    return res.status(200).json({
        ok: true,
        you: {
            uid: user.uid,
            email: user.email || null,
            role: typeof role === "string" ? role : null,
            resolvedRole,
            adminsFlag,
            adminEmailsConfigured,
            emailListedInEnv,
            isFirstEnvEmail,
            rtdbOk,
        },
        unexpected: unexpected.slice(0, 20),
        ledgerTypes: types,
    });
});
