/**
 * /api/admin?action=diag   (owner only)
 *
 * PHASE 98 — make the P82 error ledger VISIBLE to the operator. The `handle`
 * wrapper already logs every uncaught server exception to
 * ledger/api_unexpected_error (path + message + stack), but until now that
 * log was invisible without Vercel log access: the owner panel just showed
 * the generic "Something went wrong" toast. This read-only surface returns
 * the newest unexpected errors so the REAL failing action and stack are one
 * click away.
 *
 * GET — bounded: reads the last 200 ledger rows only, returns the newest 20
 *       unexpected errors plus a type histogram of the window. Never writes,
 *       never exposes secrets, never touches user balances.
 */
import { handle, requireAdmin, rtdb } from "../lib/firebase";

export default handle(async (req, res) => {
  await requireAdmin(req);
  const db = rtdb();
  const snap = await db.ref("ledger").limitToLast(200).once("value");
  const all = (snap.val() || {}) as Record<string, any>;
  const unexpected: Array<{ path: string | null; message: string | null; stack: string | null; at: number | null }> = [];
  const types: Record<string, number> = {};
  for (const row of Object.values(all)) {
    const t = String(row?.type || "unknown");
    types[t] = (types[t] || 0) + 1;
    if (t === "api_unexpected_error") {
      unexpected.push({
        path: row?.path ?? null,
        message: row?.message ?? null,
        stack: row?.stack ?? null,
        at: Number(row?.at) || null,
      });
    }
  }
  unexpected.sort((a, b) => (b.at || 0) - (a.at || 0));
  return res.status(200).json({ ok: true, unexpected: unexpected.slice(0, 20), ledgerTypes: types });
});
