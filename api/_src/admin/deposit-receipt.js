/**
 * P134 — GET/POST /api/admin?action=deposit-receipt   (admins only)
 * Body: { id: "<sha256 hex>" } — returns the PRIVATELY stored P2P deposit
 * receipt image (data URL). depositReceipts is denied to every client by
 * database.rules.json; this endpoint is the owner panel's only way to open
 * a submitted receipt, and requireAdmin + the explicit getAdminRole check
 * keep it that way.
 */
import { handle, requireUser, rtdb, HttpError } from "../lib/firebase";
import { getAdminRole } from "../lib/platform";
export default handle(async (req, res) => {
    const user = await requireUser(req);
    if (!(await getAdminRole(user)))
        throw new HttpError(403, "FORBIDDEN", "Admins only");
    if (req.method !== "POST" && req.method !== "GET")
        throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST or GET only");
    const raw = typeof req.body === "string" ? (() => { try {
        return JSON.parse(req.body);
    }
    catch {
        return {};
    } })() : req.body || {};
    const url = new URL(req.url || "/", "http://localhost");
    const id = String(raw?.id || url.searchParams.get("id") || "");
    if (!/^[a-f0-9]{8,64}$/.test(id))
        throw new HttpError(400, "BAD_ID", "Invalid receipt id");
    const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val();
    if (!row?.dataUrl)
        throw new HttpError(404, "NOT_FOUND", "Receipt not found");
    return res.status(200).json({ ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 });
});
