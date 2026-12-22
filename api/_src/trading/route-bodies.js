const trimmed = (v) => typeof v === "string" && v.trim() !== "" ? v.trim() : null;
const numOrNull = (v) => {
    if (v == null || v === "")
        return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};
const numOrUndef = (v) => {
    if (v == null || v === "")
        return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
};
/** POST /api/trading?action=order body → store.placeOrder request. */
export function orderBodyToPlaceOrderRequest(body) {
    const requestId = trimmed(body.requestId);
    return {
        accountId: String(body.accountId),
        symbol: String(body.symbol || ""),
        side: body.side,
        lots: Number(body.lots),
        kind: body.kind,
        price: numOrNull(body.price),
        sl: numOrNull(body.sl),
        tp: numOrNull(body.tp),
        comment: typeof body.comment === "string" ? body.comment : undefined,
        // PHASE 61 §10 — the payload-forwarding fix: the ticket sends "Day"
        // expiry and trailing percent, the route used to drop both.
        expiryAt: numOrNull(body.expiryAt),
        tsPct: numOrNull(body.tsPct),
        requestId: requestId ? requestId.slice(0, 64) : null,
    };
}
/** POST /api/trading?action=modify-order body → store.modifyOrder patch.
 *  `undefined` = "leave unchanged", `null` = "clear" (SL/TP/expiry). */
export function modifyOrderBodyToPatch(body) {
    return {
        price: numOrUndef(body.price),
        lots: numOrUndef(body.lots),
        sl: body.sl !== undefined ? numOrNull(body.sl) : undefined,
        tp: body.tp !== undefined ? numOrNull(body.tp) : undefined,
        // PHASE 61 §7 — trailing percent and expiry are now modifiable
        tsPct: body.tsPct !== undefined ? numOrUndef(body.tsPct) : undefined,
        expiryAt: body.expiryAt !== undefined ? numOrNull(body.expiryAt) : undefined,
    };
}
